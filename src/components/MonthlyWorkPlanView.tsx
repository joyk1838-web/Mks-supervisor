import React, { useState, useEffect, useMemo } from 'react';
import { 
  Calendar as CalendarIcon, 
  CalendarDays, 
  Download, 
  Share2, 
  Send, 
  Lock, 
  Unlock, 
  Plus, 
  Search, 
  Filter, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  ChevronRight, 
  ChevronLeft, 
  RefreshCw, 
  FileText, 
  Copy, 
  Eye, 
  Users, 
  SlidersHorizontal, 
  X, 
  Sparkles, 
  Check, 
  Edit3, 
  Trash2, 
  History, 
  ShieldCheck, 
  Building2,
  CalendarRange
} from 'lucide-react';
import { format, addMonths, subMonths, parseISO } from 'date-fns';
import { TaskTemplate, ExactFrequency } from '../types/taskMaster';
import { 
  MonthlyPlanTask, 
  MonthlyWorkPlanDocument, 
  MonthlyPlanTaskStatus 
} from '../types/monthlyPlan';
import { 
  MONTH_NAMES, 
  getMonthWeekIntervals, 
  createMonthlyPlanDocument, 
  calculatePlanSummary, 
  saveMonthlyWorkPlanToFirestore, 
  generateMonthlyPlanPDF, 
  generateWhatsAppMessage 
} from '../services/monthlyPlanService';
import { OFFICIAL_SOW_AREAS } from '../constants/mksSowTasks';
import { subscribeToCollection } from '../services/db';

interface MonthlyWorkPlanViewProps {
  templates: TaskTemplate[];
  supervisorName?: string;
  onNavigateToTaskMaster?: () => void;
}

const FREQUENCY_BADGES: Record<string, { label: string; bg: string; text: string; border: string }> = {
  weekly: { label: 'Weekly', bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  '2x_weekly': { label: '2x Weekly', bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  fortnightly: { label: 'Fortnightly', bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
  monthly: { label: 'Monthly', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  '2_monthly': { label: 'Two Monthly', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  quarterly: { label: 'Quarterly', bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' },
  when_required: { label: 'WR', bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
  daily: { label: 'Daily', bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-200' }
};

const STATUS_BADGES: Record<MonthlyPlanTaskStatus, { label: string; bg: string; text: string; border: string }> = {
  PLANNED: { label: 'PLANNED', bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
  ASSIGNED: { label: 'ASSIGNED', bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200' },
  'IN PROGRESS': { label: 'IN PROGRESS', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  COMPLETED: { label: 'COMPLETED', bg: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-200' },
  POSTPONED: { label: 'POSTPONED', bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-300' },
  RESCHEDULED: { label: 'RESCHEDULED', bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200' },
  CANCELLED: { label: 'CANCELLED', bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200' }
};

export default function MonthlyWorkPlanView({
  templates,
  supervisorName = 'MD JOY HOSSEN',
  onNavigateToTaskMaster
}: MonthlyWorkPlanViewProps) {
  // Current real-world date
  const now = new Date();
  const currentRealYear = now.getFullYear();
  const currentRealMonth = now.getMonth() + 1; // 1-12
  const nextRealDate = addMonths(now, 1);
  const nextRealYear = nextRealDate.getFullYear();
  const nextRealMonth = nextRealDate.getMonth() + 1;

  // Selected planning month state
  const [selectedYear, setSelectedYear] = useState<number>(nextRealYear);
  const [selectedMonth, setSelectedMonth] = useState<number>(nextRealMonth);

  // Firestore Saved Plans Map (planId -> MonthlyWorkPlanDocument)
  const [savedPlans, setSavedPlans] = useState<Record<string, MonthlyWorkPlanDocument>>({});
  const [loadingPlans, setLoadingPlans] = useState<boolean>(true);

  // Active loaded plan state
  const [activePlan, setActivePlan] = useState<MonthlyWorkPlanDocument | null>(null);

  // Save state
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [saveMessage, setSaveMessage] = useState<string>('');

  // UI Filters
  const [selectedWeekFilter, setSelectedWeekFilter] = useState<number | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [frequencyFilter, setFrequencyFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [areaFilter, setAreaFilter] = useState('ALL');

  // Modals
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  const [showEditTaskModal, setShowEditTaskModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  // Task being edited
  const [editingTask, setEditingTask] = useState<MonthlyPlanTask | null>(null);

  // New task form state
  const [newTaskForm, setNewTaskForm] = useState({
    name: '',
    area: 'MAIN LOBBY',
    date: format(new Date(selectedYear, selectedMonth - 1, 1), 'yyyy-MM-dd'),
    frequency: 'monthly' as ExactFrequency,
    assignedWorker: 'UNASSIGNED',
    assignedTeam: 'MKS Specialized Team',
    supportHeadcount: 1,
    remarks: 'Customer Request / Ad-Hoc Requirement',
    isAdHoc: true
  });

  // Copy notification
  const [copySuccess, setCopySuccess] = useState(false);

  // 1. Subscribe to Firestore monthlyWorkPlans
  useEffect(() => {
    const unsub = subscribeToCollection('monthlyWorkPlans', (data) => {
      const planMap: Record<string, MonthlyWorkPlanDocument> = {};
      (data as MonthlyWorkPlanDocument[]).forEach(p => {
        if (p && p.id) {
          planMap[p.id] = p;
        }
      });
      setSavedPlans(planMap);
      setLoadingPlans(false);
    });

    return () => unsub();
  }, []);

  // 2. Load or generate plan when selectedYear / selectedMonth changes
  useEffect(() => {
    const targetPlanId = `mwp_${selectedYear}_${String(selectedMonth).padStart(2, '0')}`;
    const existing = savedPlans[targetPlanId];

    if (existing) {
      setActivePlan(existing);
    } else {
      // Auto-generate fresh plan from Master SOW
      const fresh = createMonthlyPlanDocument(selectedYear, selectedMonth, templates, supervisorName);
      setActivePlan(fresh);
    }
  }, [selectedYear, selectedMonth, savedPlans, templates, supervisorName]);

  // Weeks for selected month
  const weekIntervals = useMemo(() => {
    return getMonthWeekIntervals(selectedYear, selectedMonth);
  }, [selectedYear, selectedMonth]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    if (!activePlan) return [];
    let list = [...activePlan.tasks];

    if (selectedWeekFilter !== 'ALL') {
      list = list.filter(t => t.weekNumber === selectedWeekFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(t => 
        t.name.toLowerCase().includes(q) || 
        t.area.toLowerCase().includes(q) ||
        (t.sowCode && t.sowCode.toLowerCase().includes(q)) ||
        (t.assignedWorker && t.assignedWorker.toLowerCase().includes(q)) ||
        (t.assignedTeam && t.assignedTeam.toLowerCase().includes(q))
      );
    }

    if (frequencyFilter !== 'ALL') {
      list = list.filter(t => t.frequency === frequencyFilter);
    }

    if (statusFilter !== 'ALL') {
      list = list.filter(t => t.status === statusFilter);
    }

    if (areaFilter !== 'ALL') {
      list = list.filter(t => t.area === areaFilter);
    }

    return list;
  }, [activePlan, selectedWeekFilter, searchQuery, frequencyFilter, statusFilter, areaFilter]);

  // Unique areas in current plan
  const planAreas = useMemo(() => {
    if (!activePlan) return [];
    const set = new Set(activePlan.tasks.map(t => t.area));
    return Array.from(set).sort();
  }, [activePlan]);

  // Handle Save with DB confirmation
  const handleSavePlan = async () => {
    if (!activePlan) return;
    setSaveStatus('saving');
    setSaveMessage('Saving Monthly Work Plan to database...');

    try {
      // If updating an existing version, record history
      const newVersion = (activePlan.version || 1) + 1;
      const historyItem = {
        version: activePlan.version || 1,
        updatedAt: format(new Date(), 'dd MMM yyyy, HH:mm'),
        updatedBy: supervisorName,
        notes: `Supervisor update (${activePlan.tasks.length} tasks)`,
        tasksCount: activePlan.tasks.length
      };

      const updatedPlan: MonthlyWorkPlanDocument = {
        ...activePlan,
        version: newVersion,
        summary: calculatePlanSummary(activePlan.tasks),
        history: [...(activePlan.history || []), historyItem],
        lastUpdated: format(new Date(), 'dd MMM yyyy, HH:mm'),
        lastUpdatedBy: supervisorName
      };

      await saveMonthlyWorkPlanToFirestore(updatedPlan);
      setActivePlan(updatedPlan);
      setSaveStatus('success');
      setSaveMessage(`✓ Saved successfully! Version ${newVersion} confirmed in database.`);
      setTimeout(() => {
        setSaveStatus('idle');
      }, 4000);
    } catch (err: any) {
      console.error('Error saving plan:', err);
      setSaveStatus('error');
      setSaveMessage(`✕ Can't save: ${err?.message || 'Database connection error'}`);
    }
  };

  // Toggle Plan Lock
  const handleToggleLock = async () => {
    if (!activePlan) return;
    const nextLocked = !activePlan.isLocked;
    const updatedPlan: MonthlyWorkPlanDocument = {
      ...activePlan,
      isLocked: nextLocked,
      status: nextLocked ? 'finalized' : 'draft',
      lastUpdated: format(new Date(), 'dd MMM yyyy, HH:mm'),
      lastUpdatedBy: supervisorName
    };
    setActivePlan(updatedPlan);

    try {
      await saveMonthlyWorkPlanToFirestore(updatedPlan);
    } catch (e) {
      console.error(e);
    }
  };

  // One-Click PDF Download
  const handleDownloadPDF = () => {
    if (!activePlan) return;
    generateMonthlyPlanPDF(activePlan);
    setShowShareModal(true);
  };

  // WhatsApp Message Copy
  const handleCopyWhatsApp = () => {
    if (!activePlan) return;
    const msg = generateWhatsAppMessage(activePlan);
    navigator.clipboard.writeText(msg);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 3000);
  };

  // Open WhatsApp Web
  const handleOpenWhatsApp = () => {
    if (!activePlan) return;
    const msg = encodeURIComponent(generateWhatsAppMessage(activePlan));
    window.open(`https://wa.me/?text=${msg}`, '_blank');
  };

  // Regenerate plan from Master SOW
  const handleRegenerateFromMaster = () => {
    if (activePlan?.isLocked) {
      alert('Plan is locked. Please unlock the plan first before re-generating.');
      return;
    }
    if (confirm('Re-generate planned work from existing Task Master SOW? Any unsaved edits will be refreshed with official schedule.')) {
      const fresh = createMonthlyPlanDocument(selectedYear, selectedMonth, templates, supervisorName);
      setActivePlan(fresh);
      alert('Re-generated fresh plan from Task Master SOW.');
    }
  };

  // Add Task to Plan
  const handleAddTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlan) return;
    if (activePlan.isLocked) {
      alert('This plan is locked. Unlock to add tasks.');
      return;
    }
    if (!newTaskForm.name.trim()) {
      alert('Please enter a task name.');
      return;
    }

    const taskDate = new Date(newTaskForm.date);
    // Find week number
    const week = weekIntervals.find(w => 
      (taskDate >= w.startDate && taskDate <= w.endDate)
    ) || weekIntervals[0];

    const newTask: MonthlyPlanTask = {
      id: `mwp_manual_${Date.now()}`,
      sowCode: newTaskForm.isAdHoc ? 'AD-HOC' : 'SOW-REQ',
      name: newTaskForm.name.trim(),
      area: newTaskForm.area,
      frequency: newTaskForm.frequency,
      date: newTaskForm.date,
      dayName: format(taskDate, 'EEEE'),
      weekNumber: week ? week.weekNumber : 1,
      assignedWorker: newTaskForm.assignedWorker,
      assignedTeam: newTaskForm.assignedTeam,
      supportHeadcount: newTaskForm.supportHeadcount,
      status: 'PLANNED',
      remarks: newTaskForm.remarks.trim(),
      isAdHoc: newTaskForm.isAdHoc
    };

    const updatedTasks = [...activePlan.tasks, newTask].sort((a, b) => a.date.localeCompare(b.date));
    const updatedPlan: MonthlyWorkPlanDocument = {
      ...activePlan,
      tasks: updatedTasks,
      summary: calculatePlanSummary(updatedTasks)
    };

    setActivePlan(updatedPlan);
    setShowAddTaskModal(false);
    setNewTaskForm({
      name: '',
      area: 'MAIN LOBBY',
      date: format(new Date(selectedYear, selectedMonth - 1, 1), 'yyyy-MM-dd'),
      frequency: 'monthly',
      assignedWorker: 'UNASSIGNED',
      assignedTeam: 'MKS Specialized Team',
      supportHeadcount: 1,
      remarks: 'Customer Request / Ad-Hoc Requirement',
      isAdHoc: true
    });
  };

  // Open Edit Task Modal
  const handleOpenEditTask = (task: MonthlyPlanTask) => {
    if (activePlan?.isLocked) {
      if (confirm('This plan is currently locked to protect the customer plan. Unlock it now to edit tasks?')) {
        handleToggleLock();
      } else {
        return;
      }
    }
    setEditingTask({ ...task });
    setShowEditTaskModal(true);
  };

  // Save Task Edits
  const handleSaveEditTask = () => {
    if (!activePlan || !editingTask) return;

    const oldTask = activePlan.tasks.find(t => t.id === editingTask.id);
    let finalTask = { ...editingTask };

    // If date changed, record original date and mark rescheduled
    if (oldTask && oldTask.date !== editingTask.date) {
      finalTask.originalDate = oldTask.originalDate || oldTask.date;
      finalTask.status = 'RESCHEDULED';
      if (!finalTask.rescheduledReason) {
        finalTask.rescheduledReason = 'Customer activity / area availability';
      }
      // Recompute dayName and week
      const newD = new Date(editingTask.date);
      finalTask.dayName = format(newD, 'EEEE');
      const wk = weekIntervals.find(w => newD >= w.startDate && newD <= w.endDate);
      if (wk) finalTask.weekNumber = wk.weekNumber;
    }

    const updatedTasks = activePlan.tasks.map(t => t.id === finalTask.id ? finalTask : t);
    setActivePlan({
      ...activePlan,
      tasks: updatedTasks,
      summary: calculatePlanSummary(updatedTasks)
    });
    setShowEditTaskModal(false);
    setEditingTask(null);
  };

  // Delete Task from Plan
  const handleDeleteTask = (taskId: string) => {
    if (!activePlan) return;
    if (activePlan.isLocked) {
      alert('Plan is locked. Unlock to modify.');
      return;
    }
    if (confirm('Remove this planned task from the monthly work plan?')) {
      const updatedTasks = activePlan.tasks.filter(t => t.id !== taskId);
      setActivePlan({
        ...activePlan,
        tasks: updatedTasks,
        summary: calculatePlanSummary(updatedTasks)
      });
    }
  };

  const isCurrentPlanningMonth = selectedYear === currentRealYear && selectedMonth === currentRealMonth;
  const isNextPlanningMonth = selectedYear === nextRealYear && selectedMonth === nextRealMonth;

  return (
    <div className="space-y-5 pb-12">
      {/* ========================================================================= */}
      {/* 1. TOP HEADER & MONTH CONTROLS */}
      {/* ========================================================================= */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 md:p-6 shadow-xl border border-slate-800">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                CUSTOMER ADVANCE WORK PLAN
              </span>
              {activePlan && (
                <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 ${
                  activePlan.isLocked 
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30' 
                    : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                }`}>
                  {activePlan.isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  {activePlan.isLocked ? 'LOCKED / FINALIZED' : 'DRAFT IN PROGRESS'} (v{activePlan.version})
                </span>
              )}
            </div>
            <h1 className="text-xl md:text-2xl font-black tracking-tight text-white flex items-center gap-2">
              <CalendarDays className="w-6 h-6 text-emerald-400" />
              MONTHLY WORK PLAN — {activePlan?.monthName.toUpperCase() || 'OCTOBER 2026'}
            </h1>
            <p className="text-slate-400 text-xs mt-1">
              Advance customer cleaning schedule calculated from Master Task List & SOW. Prepares professional 1-click PDF for Boss & Customer approval.
            </p>
          </div>

          {/* Quick Month Selectors */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Pill: Current Month */}
            <button
              onClick={() => {
                setSelectedYear(currentRealYear);
                setSelectedMonth(currentRealMonth);
              }}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                isCurrentPlanningMonth
                  ? 'bg-emerald-500 text-slate-950 font-black shadow-lg shadow-emerald-500/20 ring-2 ring-emerald-400'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Current: {MONTH_NAMES[currentRealMonth - 1]} {currentRealYear}
            </button>

            {/* Quick Pill: Next Month (Prominent User Target) */}
            <button
              onClick={() => {
                setSelectedYear(nextRealYear);
                setSelectedMonth(nextRealMonth);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                isNextPlanningMonth
                  ? 'bg-emerald-500 text-slate-950 font-black shadow-lg shadow-emerald-500/20 ring-2 ring-emerald-400'
                  : 'bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40'
              }`}
            >
              <CalendarIcon className="w-3.5 h-3.5" />
              Next Month: {MONTH_NAMES[nextRealMonth - 1]} {nextRealYear}
            </button>

            {/* Custom Month Selector Dropdown */}
            <div className="flex items-center gap-1 bg-slate-800 border border-slate-700 rounded-xl px-2 py-1">
              <span className="text-[10px] text-slate-400 uppercase font-bold pl-1">Plan Month:</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                aria-label="Select planning month"
                className="bg-transparent text-xs text-white font-bold focus:outline-none cursor-pointer pr-1 py-1"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx + 1} className="bg-slate-800 text-white">
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                aria-label="Select planning year"
                className="bg-transparent text-xs text-emerald-400 font-bold focus:outline-none cursor-pointer pr-1 py-1"
              >
                {[2025, 2026, 2027, 2028].map(y => (
                  <option key={y} value={y} className="bg-slate-800 text-white">
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Plan History & Versions Button */}
            <button
              onClick={() => setShowHistoryModal(true)}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 transition"
              title="View Plan History & Version Snapshots"
            >
              <History className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Action Button Row */}
        <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* ONE-CLICK DOWNLOAD PDF (CORE REQUIREMENT) */}
            <button
              onClick={handleDownloadPDF}
              className="px-4 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-emerald-500/25 flex items-center gap-2 transition active:scale-95 cursor-pointer"
            >
              <Download className="w-4 h-4 stroke-[2.5]" />
              📄 DOWNLOAD MONTHLY PLAN PDF
            </button>

            {/* PREVIEW REPORT */}
            <button
              onClick={() => setShowPreviewModal(true)}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 transition"
            >
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              Preview Report
            </button>

            {/* SHARE / WHATSAPP */}
            <button
              onClick={() => setShowShareModal(true)}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-xl border border-slate-700 flex items-center gap-1.5 transition"
            >
              <Share2 className="w-3.5 h-3.5 text-emerald-400" />
              Share & WhatsApp
            </button>

            {/* ADD PLANNED TASK */}
            <button
              onClick={() => setShowAddTaskModal(true)}
              disabled={activePlan?.isLocked}
              className={`px-3.5 py-2 font-bold text-xs rounded-xl flex items-center gap-1.5 transition ${
                activePlan?.isLocked 
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-800' 
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500'
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              + Add Planned Task
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* SAVE PLAN BUTTON WITH DATABASE CONFIRMATION */}
            <button
              onClick={handleSavePlan}
              disabled={saveStatus === 'saving'}
              className={`px-4 py-2 font-black text-xs rounded-xl transition flex items-center gap-1.5 ${
                saveStatus === 'saving'
                  ? 'bg-slate-700 text-slate-400 cursor-wait'
                  : saveStatus === 'success'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/30'
              }`}
            >
              {saveStatus === 'saving' ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  SAVING...
                </>
              ) : saveStatus === 'success' ? (
                <>
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ✓ SAVED SUCCESSFULLY
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  SAVE PLAN
                </>
              )}
            </button>

            {/* LOCK / UNLOCK TOGGLE */}
            <button
              onClick={handleToggleLock}
              className={`px-3 py-2 text-xs font-bold rounded-xl border transition flex items-center gap-1.5 ${
                activePlan?.isLocked
                  ? 'bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border-rose-500/40'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
              }`}
            >
              {activePlan?.isLocked ? <Lock className="w-3.5 h-3.5 text-rose-400" /> : <Unlock className="w-3.5 h-3.5 text-slate-400" />}
              {activePlan?.isLocked ? 'UNLOCK / EDIT' : 'LOCK PLAN'}
            </button>

            {/* REFRESH FROM MASTER SOW */}
            <button
              onClick={handleRegenerateFromMaster}
              title="Re-sync with latest Task Master & SOW"
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl border border-slate-700 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Database Confirmation Feedback Notice */}
        {saveStatus === 'error' && (
          <div className="mt-3 p-2.5 bg-rose-500/20 border border-rose-500/40 rounded-xl text-rose-200 text-xs font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 2. MONTHLY PLAN DASHBOARD (KPI METRICS) */}
      {/* ========================================================================= */}
      {activePlan && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Planned</span>
            <div className="text-2xl font-black text-slate-900 mt-1">{activePlan.summary.total}</div>
            <span className="text-[10px] font-semibold text-emerald-600 mt-0.5 block">SOW Tasks</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Weekly Tasks</span>
            <div className="text-2xl font-black text-sky-600 mt-1">{activePlan.summary.weekly}</div>
            <span className="text-[10px] font-semibold text-slate-500 mt-0.5 block">Routine cycles</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Fortnightly</span>
            <div className="text-2xl font-black text-purple-600 mt-1">{activePlan.summary.fortnightly}</div>
            <span className="text-[10px] font-semibold text-slate-500 mt-0.5 block">14-Day cycles</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Monthly Tasks</span>
            <div className="text-2xl font-black text-emerald-600 mt-1">{activePlan.summary.monthly}</div>
            <span className="text-[10px] font-semibold text-slate-500 mt-0.5 block">Deep cleaning</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Two Monthly</span>
            <div className="text-2xl font-black text-amber-600 mt-1">{activePlan.summary.twoMonthly}</div>
            <span className="text-[10px] font-semibold text-slate-500 mt-0.5 block">60-Day cycle</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Quarterly Tasks</span>
            <div className="text-2xl font-black text-rose-600 mt-1">{activePlan.summary.quarterly}</div>
            <span className="text-[10px] font-semibold text-slate-500 mt-0.5 block">Periodic critical</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">WR Tasks</span>
            <div className="text-2xl font-black text-orange-600 mt-1">{activePlan.summary.wr}</div>
            <span className="text-[10px] font-semibold text-slate-500 mt-0.5 block">When required</span>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. WEEK-BY-WEEK SELECTOR TABS */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-xs space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-slate-700 px-1">
          <span className="flex items-center gap-1.5">
            <CalendarRange className="w-4 h-4 text-emerald-600" />
            WEEK-BY-WEEK SCHEDULE VIEW — {activePlan?.monthName.toUpperCase()}
          </span>
          <span className="text-slate-400 font-normal">
            Showing <strong className="text-slate-700">{filteredTasks.length}</strong> of {activePlan?.tasks.length} planned tasks
          </span>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            onClick={() => setSelectedWeekFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              selectedWeekFilter === 'ALL'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
            }`}
          >
            All Weeks ({activePlan?.tasks.length || 0})
          </button>

          {weekIntervals.map(w => {
            const count = activePlan?.tasks.filter(t => t.weekNumber === w.weekNumber).length || 0;
            const isSelected = selectedWeekFilter === w.weekNumber;
            return (
              <button
                key={w.weekNumber}
                onClick={() => setSelectedWeekFilter(w.weekNumber)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-500'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <span>WEEK {w.weekNumber}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                  isSelected ? 'bg-emerald-800 text-emerald-100' : 'bg-slate-200 text-slate-700'
                }`}>
                  {w.label} • {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. SEARCH & FILTER TOOLBAR */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[220px] relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search task, area, SOW code, or team..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Frequency Filter */}
          <select
            value={frequencyFilter}
            onChange={(e) => setFrequencyFilter(e.target.value)}
            aria-label="Filter by frequency"
            className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            <option value="ALL">All Frequencies</option>
            <option value="weekly">Weekly</option>
            <option value="2x_weekly">2x Weekly</option>
            <option value="fortnightly">Fortnightly</option>
            <option value="monthly">Monthly</option>
            <option value="2_monthly">Two Monthly</option>
            <option value="quarterly">Quarterly</option>
            <option value="when_required">When Required (WR)</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by task status"
            className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="PLANNED">PLANNED</option>
            <option value="ASSIGNED">ASSIGNED</option>
            <option value="RESCHEDULED">RESCHEDULED</option>
            <option value="IN PROGRESS">IN PROGRESS</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="POSTPONED">POSTPONED</option>
          </select>

          {/* Area Filter */}
          <select
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            aria-label="Filter by area"
            className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 font-semibold focus:outline-none focus:border-emerald-500 cursor-pointer max-w-[160px]"
          >
            <option value="ALL">All Areas</option>
            {planAreas.map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>

          {(searchQuery || frequencyFilter !== 'ALL' || statusFilter !== 'ALL' || areaFilter !== 'ALL') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setFrequencyFilter('ALL');
                setStatusFilter('ALL');
                setAreaFilter('ALL');
              }}
              className="text-xs text-slate-400 hover:text-slate-600 font-medium px-1.5"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 5. MONTHLY PLAN TABLE (CUSTOMER FORMAT) */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-500" />
            <h2 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              {activePlan?.monthName} Planned Cleaning Schedule
            </h2>
          </div>
          <div className="text-xs text-slate-500 font-medium">
            SOW Tasks: <span className="font-bold text-slate-800">{filteredTasks.length}</span> items
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="p-12 text-center">
            <CalendarDays className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-700">No planned tasks match the active filter</p>
            <p className="text-xs text-slate-400 mt-1">Try resetting search filters or changing the week view.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100/70 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  <th className="py-3 px-3.5">Date</th>
                  <th className="py-3 px-3">Day</th>
                  <th className="py-3 px-3.5">Area</th>
                  <th className="py-3 px-4">Task Name</th>
                  <th className="py-3 px-3">Frequency</th>
                  <th className="py-3 px-3.5">Assigned Worker / Team</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3.5">Remarks</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTasks.map((t, idx) => {
                  const freqBadge = FREQUENCY_BADGES[t.frequency] || { label: t.frequency, bg: 'bg-slate-100', text: 'text-slate-700', border: 'border-slate-200' };
                  const statusBadge = STATUS_BADGES[t.status] || STATUS_BADGES.PLANNED;

                  return (
                    <tr 
                      key={t.id} 
                      className={`hover:bg-slate-50/80 transition-colors ${
                        idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                      }`}
                    >
                      {/* Date */}
                      <td className="py-3 px-3.5 font-mono text-[11px] font-bold text-slate-800 whitespace-nowrap">
                        {format(new Date(t.date), 'dd MMM yyyy')}
                        {t.originalDate && t.originalDate !== t.date && (
                          <span className="block text-[9px] text-purple-600 font-sans">
                            Orig: {format(new Date(t.originalDate), 'dd MMM')}
                          </span>
                        )}
                      </td>

                      {/* Day */}
                      <td className="py-3 px-3 text-slate-600 font-medium whitespace-nowrap">
                        {t.dayName}
                      </td>

                      {/* Area */}
                      <td className="py-3 px-3.5 font-bold text-slate-900 whitespace-nowrap">
                        <span className="inline-block max-w-[170px] truncate" title={t.area}>
                          {t.area}
                        </span>
                      </td>

                      {/* Task Name */}
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        <button
                          type="button"
                          onClick={() => handleOpenEditTask(t)}
                          className="text-left group/btn flex items-center gap-1.5 hover:text-blue-600 transition cursor-pointer"
                          title="Click to edit task"
                        >
                          <span className="group-hover/btn:underline">{t.name}</span>
                          <Edit3 className="w-3 h-3 text-slate-300 group-hover/btn:text-blue-600 shrink-0" />
                          {t.isAdHoc && (
                            <span className="ml-1 inline-block text-[9px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-300 px-1.5 py-0.2 rounded-sm">
                              AD-HOC
                            </span>
                          )}
                        </button>
                      </td>

                      {/* Frequency */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold border ${freqBadge.bg} ${freqBadge.text} ${freqBadge.border}`}>
                          {freqBadge.label}
                        </span>
                      </td>

                      {/* Assigned Worker / Team */}
                      <td className="py-3 px-3.5 text-slate-700 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="font-medium text-xs">
                            {t.assignedWorker && t.assignedWorker !== 'UNASSIGNED' ? (
                              <strong className="text-slate-900">{t.assignedWorker}</strong>
                            ) : (
                              <span className="text-slate-500">{t.assignedTeam || 'MKS Squad'}</span>
                            )}
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-black border ${statusBadge.bg} ${statusBadge.text} ${statusBadge.border}`}>
                          {statusBadge.label}
                        </span>
                      </td>

                      {/* Remarks */}
                      <td className="py-3 px-3.5 text-slate-500 text-[11px] max-w-[200px] truncate">
                        {t.rescheduledReason ? (
                          <span className="text-purple-700 font-medium">{t.rescheduledReason}</span>
                        ) : (
                          t.remarks || '-'
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleOpenEditTask(t)}
                            title="Edit task name, area, date, or worker"
                            className="px-2.5 py-1 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            onClick={() => handleDeleteTask(t.id)}
                            disabled={activePlan?.isLocked}
                            title="Remove task from plan"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition disabled:opacity-30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 6. MODALS */}
      {/* ========================================================================= */}

      {/* A. PREVIEW REPORT MODAL */}
      {showPreviewModal && activePlan && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
            {/* Modal Header */}
            <div className="p-4 md:p-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold tracking-widest text-emerald-400 uppercase">
                  Customer Presentation Preview
                </span>
                <h3 className="text-base md:text-lg font-black tracking-tight">
                  MONTHLY CLEANING WORK PLAN — {activePlan.monthName.toUpperCase()}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDownloadPDF}
                  className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black rounded-xl flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
                <button
                  onClick={() => setShowPreviewModal(false)}
                  className="p-2 hover:bg-slate-800 text-slate-400 hover:text-white rounded-xl transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 md:p-6 overflow-y-auto space-y-6 text-slate-800 text-xs">
              {/* Report Header Card */}
              <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50 space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="text-sm font-black text-slate-900">NETTOYAGE STATION @ MKS INSTRUMENTS</h4>
                    <p className="text-[11px] text-slate-500">Service Level Agreement & SOW Compliance Monthly Planning</p>
                  </div>
                  <div className="text-right">
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      ADVANCE PLAN
                    </span>
                    <p className="text-[10px] text-slate-400 mt-1">Generated: {activePlan.generatedDate}</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/80 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div><strong className="text-slate-500">Planning Month:</strong> <span className="font-bold text-slate-900">{activePlan.monthName}</span></div>
                  <div><strong className="text-slate-500">Prepared By:</strong> <span className="font-bold text-slate-900">{activePlan.generatedBy} (Supervisor)</span></div>
                  <div><strong className="text-slate-500">Target Customer:</strong> <span className="font-bold text-slate-900">MKS Instruments Management</span></div>
                  <div><strong className="text-slate-500">Version:</strong> <span className="font-bold text-slate-900">v{activePlan.version}</span></div>
                </div>
              </div>

              {/* Summary Metrics */}
              <div>
                <h5 className="font-bold text-slate-900 mb-2 uppercase text-[11px] tracking-wider">Plan Summary Metrics</h5>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
                  <div className="p-2 bg-slate-100 rounded-xl"><span className="text-lg font-black text-slate-900 block">{activePlan.summary.total}</span><span className="text-[9px] text-slate-500 font-bold uppercase">Total Tasks</span></div>
                  <div className="p-2 bg-sky-50 rounded-xl"><span className="text-lg font-black text-sky-700 block">{activePlan.summary.weekly}</span><span className="text-[9px] text-sky-600 font-bold uppercase">Weekly</span></div>
                  <div className="p-2 bg-purple-50 rounded-xl"><span className="text-lg font-black text-purple-700 block">{activePlan.summary.fortnightly}</span><span className="text-[9px] text-purple-600 font-bold uppercase">Fortnightly</span></div>
                  <div className="p-2 bg-emerald-50 rounded-xl"><span className="text-lg font-black text-emerald-700 block">{activePlan.summary.monthly}</span><span className="text-[9px] text-emerald-600 font-bold uppercase">Monthly</span></div>
                  <div className="p-2 bg-amber-50 rounded-xl"><span className="text-lg font-black text-amber-700 block">{activePlan.summary.twoMonthly}</span><span className="text-[9px] text-amber-600 font-bold uppercase">Two Monthly</span></div>
                  <div className="p-2 bg-rose-50 rounded-xl"><span className="text-lg font-black text-rose-700 block">{activePlan.summary.quarterly}</span><span className="text-[9px] text-rose-600 font-bold uppercase">Quarterly</span></div>
                </div>
              </div>

              {/* Key Periodic Activities */}
              <div>
                <h5 className="font-bold text-slate-900 mb-2 uppercase text-[11px] tracking-wider">Key Periodic & Deep Cleaning Work</h5>
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-100 text-slate-600 font-bold">
                      <tr>
                        <th className="p-2">Date</th>
                        <th className="p-2">Area</th>
                        <th className="p-2">Task</th>
                        <th className="p-2">Frequency</th>
                        <th className="p-2">Team</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activePlan.tasks
                        .filter(t => t.frequency === 'quarterly' || t.frequency === '2_monthly' || t.frequency === 'monthly')
                        .slice(0, 6)
                        .map(t => (
                          <tr key={t.id}>
                            <td className="p-2 font-mono">{t.date}</td>
                            <td className="p-2 font-bold">{t.area}</td>
                            <td className="p-2">{t.name}</td>
                            <td className="p-2 font-bold uppercase text-[10px]">{t.frequency}</td>
                            <td className="p-2 text-slate-500">{t.assignedTeam}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Weekly Highlights */}
              <div>
                <h5 className="font-bold text-slate-900 mb-2 uppercase text-[11px] tracking-wider">Weekly Schedule Structure</h5>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  {weekIntervals.map(w => {
                    const count = activePlan.tasks.filter(t => t.weekNumber === w.weekNumber).length;
                    return (
                      <div key={w.weekNumber} className="p-3 border border-slate-200 rounded-xl bg-slate-50/50">
                        <span className="font-black text-slate-800 block">WEEK {w.weekNumber}</span>
                        <span className="text-[10px] text-slate-500 block">{w.label}</span>
                        <div className="mt-2 text-sm font-bold text-emerald-600">{count} tasks</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-400">
                Ready for client distribution • All {activePlan.tasks.length} tasks ready
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowPreviewModal(false)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs transition"
                >
                  Close Preview
                </button>
                <button
                  onClick={handleDownloadPDF}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Generate & Download PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* B. SHARE & WHATSAPP MODAL */}
      {showShareModal && activePlan && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold">
                  <Check className="w-5 h-5 stroke-[2.5]" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">PDF GENERATED & READY</h3>
                  <p className="text-xs text-slate-500">Monthly Plan for {activePlan.monthName}</p>
                </div>
              </div>
              <button onClick={() => setShowShareModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">WhatsApp Summary Text</span>
              <pre className="p-3 bg-white rounded-xl border border-slate-200 text-[11px] font-mono text-slate-800 whitespace-pre-wrap max-h-48 overflow-y-auto">
                {generateWhatsAppMessage(activePlan)}
              </pre>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                onClick={handleCopyWhatsApp}
                className="py-2.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
              >
                {copySuccess ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copySuccess ? 'Copied to Clipboard!' : 'Copy Summary'}
              </button>

              <button
                onClick={handleOpenWhatsApp}
                className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition shadow-sm"
              >
                <Send className="w-4 h-4" />
                Send via WhatsApp
              </button>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <button
                onClick={handleDownloadPDF}
                className="w-full py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs flex items-center justify-center gap-2 transition"
              >
                <Download className="w-4 h-4" />
                Download PDF File Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* C. EDIT TASK MODAL */}
      {showEditTaskModal && editingTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-blue-600 uppercase">Adjust Scheduled Date & Team</span>
                <h3 className="text-base font-black text-slate-900">{editingTask.name}</h3>
                <p className="text-xs text-slate-500">{editingTask.area}</p>
              </div>
              <button onClick={() => setShowEditTaskModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Task Name</label>
                <input
                  type="text"
                  value={editingTask.name}
                  onChange={(e) => setEditingTask({ ...editingTask, name: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Area / Location</label>
                <input
                  type="text"
                  list="sow-areas-list-edit"
                  value={editingTask.area}
                  onChange={(e) => setEditingTask({ ...editingTask, area: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                <datalist id="sow-areas-list-edit">
                  {OFFICIAL_SOW_AREAS.map(a => <option key={a} value={a} />)}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Scheduled Date</label>
                  <input
                    type="date"
                    value={editingTask.date}
                    onChange={(e) => setEditingTask({ ...editingTask, date: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Frequency</label>
                  <select
                    value={editingTask.frequency}
                    onChange={(e) => setEditingTask({ ...editingTask, frequency: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="2x_weekly">2x Weekly</option>
                    <option value="fortnightly">Fortnightly</option>
                    <option value="monthly">Monthly</option>
                    <option value="2_monthly">Two Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="when_required">When Required (WR)</option>
                    <option value="daily">Daily</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Status</label>
                <select
                  value={editingTask.status}
                  onChange={(e) => setEditingTask({ ...editingTask, status: e.target.value as MonthlyPlanTaskStatus })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                >
                  <option value="PLANNED">PLANNED</option>
                  <option value="ASSIGNED">ASSIGNED</option>
                  <option value="RESCHEDULED">RESCHEDULED</option>
                  <option value="IN PROGRESS">IN PROGRESS</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="POSTPONED">POSTPONED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Assigned Worker</label>
                  <input
                    type="text"
                    placeholder="e.g. FATIK or UNASSIGNED"
                    value={editingTask.assignedWorker || ''}
                    onChange={(e) => setEditingTask({ ...editingTask, assignedWorker: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Operational Team</label>
                  <input
                    type="text"
                    placeholder="e.g. Hygiene Squad"
                    value={editingTask.assignedTeam || ''}
                    onChange={(e) => setEditingTask({ ...editingTask, assignedTeam: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Rescheduled Reason / Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. Customer activity / area availability"
                  value={editingTask.rescheduledReason || editingTask.remarks || ''}
                  onChange={(e) => setEditingTask({ ...editingTask, rescheduledReason: e.target.value, remarks: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={() => setShowEditTaskModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEditTask}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* D. ADD EXTRA TASK MODAL */}
      {showAddTaskModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-indigo-600 uppercase">+ Add Planned SOW Task</span>
                <h3 className="text-base font-black text-slate-900">Add Task to {activePlan?.monthName}</h3>
              </div>
              <button onClick={() => setShowAddTaskModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddTaskSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Task Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Glass panel cleaning or High-pressure scrubbing"
                  value={newTaskForm.name}
                  onChange={(e) => setNewTaskForm({ ...newTaskForm, name: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Area *</label>
                <input
                  type="text"
                  required
                  list="sow-areas-list"
                  placeholder="e.g. MAIN LOBBY or PRODUCTION"
                  value={newTaskForm.area}
                  onChange={(e) => setNewTaskForm({ ...newTaskForm, area: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
                <datalist id="sow-areas-list">
                  {OFFICIAL_SOW_AREAS.map(a => <option key={a} value={a} />)}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Planned Date *</label>
                  <input
                    type="date"
                    required
                    value={newTaskForm.date}
                    onChange={(e) => setNewTaskForm({ ...newTaskForm, date: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Frequency</label>
                  <select
                    value={newTaskForm.frequency}
                    onChange={(e) => setNewTaskForm({ ...newTaskForm, frequency: e.target.value as ExactFrequency })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="2x_weekly">2x Weekly</option>
                    <option value="fortnightly">Fortnightly</option>
                    <option value="monthly">Monthly</option>
                    <option value="2_monthly">Two Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="when_required">When Required (WR)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Assigned Worker</label>
                  <input
                    type="text"
                    placeholder="e.g. MD SHAHEEN or UNASSIGNED"
                    value={newTaskForm.assignedWorker}
                    onChange={(e) => setNewTaskForm({ ...newTaskForm, assignedWorker: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Team</label>
                  <input
                    type="text"
                    placeholder="e.g. Hygiene Squad"
                    value={newTaskForm.assignedTeam}
                    onChange={(e) => setNewTaskForm({ ...newTaskForm, assignedTeam: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. Special client request / deep cleaning"
                  value={newTaskForm.remarks}
                  onChange={(e) => setNewTaskForm({ ...newTaskForm, remarks: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="adhoc-check"
                  checked={newTaskForm.isAdHoc}
                  onChange={(e) => setNewTaskForm({ ...newTaskForm, isAdHoc: e.target.checked })}
                  className="w-4 h-4 text-indigo-600 rounded"
                />
                <label htmlFor="adhoc-check" className="font-bold text-slate-700">
                  Mark as AD-HOC / CUSTOMER REQUEST
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddTaskModal(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs"
                >
                  Add to Monthly Plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* E. PLAN HISTORY & VERSION SNAPSHOTS MODAL */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-black text-slate-900">Saved Monthly Plans Database</h3>
              </div>
              <button onClick={() => setShowHistoryModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Every monthly work plan created or finalized is preserved in Firestore. Select any month to view or regenerate PDF.
            </p>

            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 text-xs">
              {Object.values(savedPlans).length === 0 ? (
                <div className="p-4 text-center text-slate-400">
                  No plans saved in database yet. Save current plan to record history.
                </div>
              ) : (
                Object.values(savedPlans).map(p => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <strong className="text-slate-800 text-sm block">{p.monthName}</strong>
                      <span className="text-[10px] text-slate-400">
                        Version {p.version} • {p.tasks?.length || 0} tasks • Updated: {p.lastUpdated || p.generatedDate}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          setSelectedYear(p.year);
                          setSelectedMonth(p.month);
                          setActivePlan(p);
                          setShowHistoryModal(false);
                        }}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold"
                      >
                        Load Plan
                      </button>
                      <button
                        onClick={() => generateMonthlyPlanPDF(p)}
                        className="p-1 text-slate-400 hover:text-emerald-600 rounded-lg"
                        title="Download PDF"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 text-right">
              <button
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
