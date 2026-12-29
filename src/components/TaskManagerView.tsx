import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  MapPin, 
  Calendar as CalendarIcon, 
  CheckCircle2, 
  Clock, 
  AlertTriangle,
  Plus,
  RefreshCw,
  Filter,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  FileText,
  FileSpreadsheet,
  Download,
  Check,
  X,
  MessageSquare,
  User,
  Layers,
  SlidersHorizontal,
  Play,
  Award,
  Zap,
  History,
  AlertCircle,
  HelpCircle,
  RotateCcw,
  ShieldAlert,
  CalendarDays,
  Printer,
  ChevronDown,
  Sparkles,
  CheckSquare,
  Flame,
  BarChart3,
  CalendarRange,
  Users,
  Share2,
  Send,
  Smartphone,
  ExternalLink,
  Square,
  Edit3
} from 'lucide-react';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  addMonths, 
  subMonths, 
  addDays, 
  isToday, 
  isSameDay, 
  eachDayOfInterval,
  getQuarter,
  parseISO,
  setMonth
} from 'date-fns';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { 
  TaskTemplate, 
  TaskOccurrence, 
  ExactFrequency, 
  OccurrenceStatus, 
  TaskType,
  FREQUENCY_LABELS,
  FREQUENCY_COLORS,
  STATUS_LABELS,
  STATUS_BADGES
} from '../types/taskMaster';
import { 
  TaskMasterService,
  mergeTemplatesWithOfficial,
  generateOccurrencesForRange, 
  seedOfficialMksTaskMaster, 
  startTaskOccurrence,
  completeTaskOccurrence, 
  verifyTaskOccurrence,
  returnTaskOccurrence,
  reassignTaskOccurrence, 
  addWorkerNoteToOccurrence, 
  activateWhenRequiredTask,
  createAdHocTaskOccurrence, 
  calculateTaskMetrics,
  calculateMissedProtectionMetrics,
  findEligiblePreviousTaskOccurrences,
  bulkCompletePreviousTasks
} from '../services/taskMasterService';
import { getSystemToday } from '../utils/timezone';
import { 
  subscribeToCollection, 
  setDocument, 
  toDate, 
  serverTimestamp,
  triggerGlobalSyncRefresh
} from '../services/db';
import { BRAND } from '../constants/brand';
import TaskMasterSettings from './TaskMasterSettings';
import TaskAssignmentModal from './TaskAssignmentModal';
import TaskShareModal from './TaskShareModal';
import TeamTrackingDashboard from './TeamTrackingDashboard';
import MonthlyWorkPlanView from './MonthlyWorkPlanView';
import { 
  OFFICIAL_MKS_SOW_TASKS, 
  OFFICIAL_MKS_TASK_TEMPLATES, 
  OFFICIAL_SOW_AREAS, 
  PREDEFINED_ADHOC_CATALOG,
  validateOfficialSowMaster 
} from '../constants/mksSowTasks';

interface TaskManagerViewProps {
  onNavigateToServiceCard?: (taskData?: any) => void;
  initialViewMode?: 'today' | 'monthly_work_plan' | 'team_tracking' | 'task_master' | 'monthly_control' | 'quarterly_control' | 'two_monthly' | 'weekly_2x' | 'when_required' | 'ad_hoc' | 'history' | 'sow_validator';
}

const MONTHS_LIST = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const WORKER_QUICK_NOTES = [
  'Cleaning completed.',
  'Area occupied.',
  'Material required.',
  'Unable to access area.',
  'Customer requested later timing.',
  'Deep machine scrubbing completed with approved chemical.'
];

export default function TaskManagerView({ onNavigateToServiceCard, initialViewMode }: TaskManagerViewProps) {
  // Navigation View Modes
  const [viewMode, setViewMode] = useState<
    'today' | 'monthly_work_plan' | 'team_tracking' | 'task_master' | 'monthly_control' | 'quarterly_control' | 'two_monthly' | 'weekly_2x' | 'when_required' | 'ad_hoc' | 'history' | 'sow_validator'
  >(initialViewMode || 'today');

  // Multi-Task Selection State for Team Assignment & Sharing
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [showBulkAssignModal, setShowBulkAssignModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [modalTargetTasks, setModalTargetTasks] = useState<TaskOccurrence[]>([]);
  const [actionSuccessNotice, setActionSuccessNotice] = useState<string | null>(null);

  // Date selection
  const [currentDate, setCurrentDate] = useState<Date>(new Date());
  const [selectedMonthIdx, setSelectedMonthIdx] = useState<number>(new Date().getMonth());
  const [selectedQuarter, setSelectedQuarter] = useState<number>(getQuarter(new Date()));

  // Role mode (Supervisor vs Cleaner view)
  const [isSupervisorMode, setIsSupervisorMode] = useState<boolean>(true);
  const [currentWorkerName, setCurrentWorkerName] = useState<string>('MD JOY HOSSEN');

  // Firestore Data State
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [persistedOccurrences, setPersistedOccurrences] = useState<Record<string, Partial<TaskOccurrence>>>({});
  const [taskLogs, setTaskLogs] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<{ id: string; name: string; role?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterArea, setFilterArea] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [filterFrequency, setFilterFrequency] = useState<string>('All');
  const [quickFilter, setQuickFilter] = useState<'all' | 'pending' | 'overdue' | 'completed' | 'missed'>('all');

  // Modals State
  const [activeOccurrence, setActiveOccurrence] = useState<TaskOccurrence | null>(null);
  
  // Complete Modal
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [completeWorkerNote, setCompleteWorkerNote] = useState('Cleaning completed.');
  const [completeWorkerName, setCompleteWorkerName] = useState('MD JOY HOSSEN');

  // Verify / Return Modal
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [verifySupervisorNote, setVerifySupervisorNote] = useState('Verified satisfactory by Supervisor.');

  // Reassign Modal
  const [showReassignModal, setShowReassignModal] = useState(false);
  const [reassignName, setReassignName] = useState('');

  // When Required (WR) Modal
  const [showWrModal, setShowWrModal] = useState(false);
  const [selectedWrTemplateId, setSelectedWrTemplateId] = useState('');
  const [wrDueDate, setWrDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [wrAssignee, setWrAssignee] = useState('MKS Cleaning Team');
  const [wrNotes, setWrNotes] = useState('');

  // AD-HOC Task Modal
  const [showAdHocModal, setShowAdHocModal] = useState(false);
  const [adHocName, setAdHocName] = useState('');
  const [adHocArea, setAdHocArea] = useState('General Area');
  const [adHocDueDate, setAdHocDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [adHocCategory, setAdHocCategory] = useState('Special Work Order');
  const [adHocAssignee, setAdHocAssignee] = useState('MKS Cleaning Team');
  const [adHocNotes, setAdHocNotes] = useState('');

  // ADD NEW TASK MODAL (Task Master Direct Create)
  const [showAddNewTaskModal, setShowAddNewTaskModal] = useState(false);
  const [newTaskName, setNewTaskName] = useState('');
  const [newTaskArea, setNewTaskArea] = useState('PRODUCTION');
  const [newTaskCustomArea, setNewTaskCustomArea] = useState('');
  const [newTaskFrequency, setNewTaskFrequency] = useState<ExactFrequency>('weekly');
  const [newTaskPriority, setNewTaskPriority] = useState<any>('medium');
  const [newTaskAssignee, setNewTaskAssignee] = useState('MKS Cleaning Team');
  const [newTaskNotes, setNewTaskNotes] = useState('');
  const [savingNewTask, setSavingNewTask] = useState(false);

  // EDIT OCCURRENCE MODAL STATE
  const [showEditOccModal, setShowEditOccModal] = useState(false);
  const [editingOcc, setEditingOcc] = useState<TaskOccurrence | null>(null);
  const [editOccName, setEditOccName] = useState('');
  const [editOccArea, setEditOccArea] = useState('');
  const [editOccDueDate, setEditOccDueDate] = useState('');
  const [editOccDueTime, setEditOccDueTime] = useState('');
  const [editOccPriority, setEditOccPriority] = useState<any>('medium');
  const [editOccAssignedTo, setEditOccAssignedTo] = useState('');
  const [editOccAssignedTeam, setEditOccAssignedTeam] = useState('');
  const [editOccSupervisorNote, setEditOccSupervisorNote] = useState('');
  const [editOccStatus, setEditOccStatus] = useState<any>('pending');
  const [savingEditOcc, setSavingEditOcc] = useState(false);

  // BULK COMPLETE PREVIOUS TASKS MODAL STATE
  const [showBulkCompletePrevModal, setShowBulkCompletePrevModal] = useState(false);
  const [bulkPrevLookbackDays, setBulkPrevLookbackDays] = useState<number>(60);
  const [bulkPrevSearch, setBulkPrevSearch] = useState('');
  const [bulkPrevSelectedIds, setBulkPrevSelectedIds] = useState<string[]>([]);
  const [bulkPrevConfirmStep, setBulkPrevConfirmStep] = useState(false);
  const [bulkPrevExecuting, setBulkPrevExecuting] = useState(false);
  const [bulkPrevError, setBulkPrevError] = useState<string | null>(null);

  // SOW Validation State
  const [sowValidationResult, setSowValidationResult] = useState<any>(null);

  // 1. Subscribe to Firestore collections
  useEffect(() => {
    const unsubTemplates = subscribeToCollection('taskTemplates', (data) => {
      setTemplates(data as TaskTemplate[]);
    });

    const unsubOccurrences = subscribeToCollection('taskOccurrences', (data) => {
      const occMap: Record<string, Partial<TaskOccurrence>> = {};
      (data as TaskOccurrence[]).forEach(o => {
        occMap[o.id] = o;
      });
      setPersistedOccurrences(occMap);
    });

    const unsubLogs = subscribeToCollection('taskLogs', (data) => {
      setTaskLogs(data);
    });

    const unsubStaff = subscribeToCollection('staff', (data) => {
      if (data && data.length > 0) {
        setStaffList(data as any[]);
      } else {
        setStaffList([
          { id: '1', name: 'MD JOY HOSSEN', role: 'Supervisor' },
          { id: '2', name: 'FATIK CHANDRA DAS', role: 'Cleaner' },
          { id: '3', name: 'MD SHAHEEN HOSSAIN', role: 'Cleaner' },
          { id: '4', name: 'ISMAIL HOSEN', role: 'Cleaner' },
          { id: '5', name: 'MD SHAKIL AHMED', role: 'Cleaner' }
        ]);
      }
      setLoading(false);
    });

    return () => {
      unsubTemplates();
      unsubOccurrences();
      unsubLogs();
      unsubStaff();
    };
  }, []);

  // Merge templates from DB with official SOW constants so all 43 tasks + any created tasks are visible across all devices
  const activeTemplates = useMemo(() => {
    const merged = mergeTemplatesWithOfficial(templates);
    return merged.filter(t => t.isActive !== false && !t.isArchived);
  }, [templates]);

  // SOW Validation report
  useEffect(() => {
    const res = validateOfficialSowMaster(activeTemplates);
    setSowValidationResult(res);
  }, [activeTemplates]);

  // Determine active date range based on viewMode
  const { dateRangeStart, dateRangeEnd } = useMemo(() => {
    if (viewMode === 'today') {
      return {
        dateRangeStart: currentDate,
        dateRangeEnd: currentDate
      };
    }
    if (viewMode === 'monthly_control') {
      const targetDate = setMonth(currentDate, selectedMonthIdx);
      return {
        dateRangeStart: startOfMonth(targetDate),
        dateRangeEnd: endOfMonth(targetDate)
      };
    }
    if (viewMode === 'quarterly_control') {
      const year = currentDate.getFullYear();
      const qStartMonth = (selectedQuarter - 1) * 3;
      const qStart = new Date(year, qStartMonth, 1);
      const qEnd = endOfMonth(new Date(year, qStartMonth + 2, 1));
      return {
        dateRangeStart: qStart,
        dateRangeEnd: qEnd
      };
    }
    if (viewMode === 'two_monthly') {
      return {
        dateRangeStart: startOfMonth(subMonths(currentDate, 1)),
        dateRangeEnd: endOfMonth(addMonths(currentDate, 1))
      };
    }
    if (viewMode === 'weekly_2x') {
      return {
        dateRangeStart: startOfWeek(currentDate, { weekStartsOn: 1 }),
        dateRangeEnd: endOfWeek(currentDate, { weekStartsOn: 1 })
      };
    }
    // Default to current month
    return {
      dateRangeStart: startOfMonth(currentDate),
      dateRangeEnd: endOfMonth(currentDate)
    };
  }, [viewMode, currentDate, selectedMonthIdx, selectedQuarter]);

  // Generate live task occurrences for the active range (with overdue retention)
  const currentOccurrences = useMemo(() => {
    return generateOccurrencesForRange(
      activeTemplates,
      dateRangeStart,
      dateRangeEnd,
      persistedOccurrences,
      true // Keep overdue visible
    );
  }, [activeTemplates, dateRangeStart, dateRangeEnd, persistedOccurrences]);

  // Filtered task occurrences
  const filteredOccurrences = useMemo(() => {
    return currentOccurrences.filter(occ => {
      // 1. View Mode Specific constraints
      if (viewMode === 'today') {
        const todayStr = format(currentDate, 'yyyy-MM-dd');
        // Include tasks due today OR past overdue tasks
        if (occ.dueDate !== todayStr && occ.status !== 'overdue') return false;
      }
      if (viewMode === 'quarterly_control') {
        if (occ.frequency !== 'quarterly') return false;
      }
      if (viewMode === 'two_monthly') {
        if (occ.frequency !== '2_monthly') return false;
      }
      if (viewMode === 'weekly_2x') {
        if (occ.frequency !== '2x_weekly') return false;
      }
      if (viewMode === 'when_required') {
        if (occ.frequency !== 'when_required') return false;
      }
      if (viewMode === 'ad_hoc') {
        if (occ.frequency !== 'ad_hoc' && occ.taskType !== 'ad_hoc') return false;
      }

      // 2. Search query (Area, Task Name, sowCode, ID, Frequency, Status)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = occ.name.toLowerCase().includes(q);
        const matchArea = occ.area.toLowerCase().includes(q);
        const matchSow = (occ.sowCode || '').toLowerCase().includes(q);
        const matchFreq = (FREQUENCY_LABELS[occ.frequency] || occ.frequency).toLowerCase().includes(q);
        const matchStatus = (STATUS_LABELS[occ.status] || occ.status).toLowerCase().includes(q);
        const matchAssignee = occ.assignedTo.toLowerCase().includes(q);
        if (!matchName && !matchArea && !matchSow && !matchFreq && !matchStatus && !matchAssignee) {
          return false;
        }
      }

      // 3. Dropdown Filters
      if (filterArea !== 'All' && occ.area !== filterArea) return false;
      if (filterStatus !== 'All' && occ.status !== filterStatus) return false;
      if (filterFrequency !== 'All' && occ.frequency !== filterFrequency) return false;

      // 4. Quick Filter Pills
      if (quickFilter === 'pending' && occ.status !== 'pending' && occ.status !== 'not_started') return false;
      if (quickFilter === 'overdue' && occ.status !== 'overdue') return false;
      if (quickFilter === 'completed' && occ.status !== 'completed' && occ.status !== 'verified') return false;
      if (quickFilter === 'missed' && occ.status !== 'missed') return false;

      return true;
    });
  }, [currentOccurrences, viewMode, currentDate, searchQuery, filterArea, filterStatus, filterFrequency, quickFilter]);

  // Metrics for active view
  const metrics = useMemo(() => {
    return calculateTaskMetrics(filteredOccurrences);
  }, [filteredOccurrences]);

  // Overall system missed & quarterly alert metrics
  const missedMetrics = useMemo(() => {
    return calculateMissedProtectionMetrics(activeTemplates, persistedOccurrences);
  }, [activeTemplates, persistedOccurrences]);

  // Area list for filter
  const areaOptions = useMemo(() => {
    const set = new Set<string>();
    activeTemplates.forEach(t => set.add(t.area));
    return ['All', ...Array.from(set).sort()];
  }, [activeTemplates]);

  // Handlers
  const handleSeedTaskMaster = async () => {
    if (!confirm('Rebuild and synchronize SOW Task Master with official specifications? Existing historical completed reports will be preserved.')) {
      return;
    }
    setSeeding(true);
    setSeedNotice(null);
    try {
      const res = await seedOfficialMksTaskMaster(templates, currentWorkerName);
      setSeedNotice(`Successfully synced ${res.added} SOW Task Master templates! 100% compliant with SOW.`);
    } catch (err: any) {
      alert(`Error synchronizing Task Master: ${err.message}`);
    } finally {
      setSeeding(false);
    }
  };

  const handleStartTask = async (occ: TaskOccurrence) => {
    try {
      await startTaskOccurrence(occ.id, currentWorkerName);
    } catch (err: any) {
      alert(`Failed to start task: ${err.message}`);
    }
  };

  const handleOpenCompleteModal = (occ: TaskOccurrence) => {
    setActiveOccurrence(occ);
    setCompleteWorkerNote(occ.workerNote || 'Cleaning completed.');
    setCompleteWorkerName(occ.assignedTo || currentWorkerName);
    setShowCompleteModal(true);
  };

  const handleConfirmComplete = async () => {
    if (!activeOccurrence) return;
    try {
      const res = await completeTaskOccurrence(
        activeOccurrence,
        completeWorkerNote,
        completeWorkerName
      );
      setShowCompleteModal(false);
      setActiveOccurrence(null);
    } catch (err: any) {
      alert(`Failed to complete task: ${err.message}`);
    }
  };

  const handleOpenVerifyModal = (occ: TaskOccurrence) => {
    setActiveOccurrence(occ);
    setVerifySupervisorNote(occ.supervisorNote || 'Verified satisfactory by Supervisor.');
    setShowVerifyModal(true);
  };

  const handleConfirmVerify = async () => {
    if (!activeOccurrence) return;
    try {
      await verifyTaskOccurrence(activeOccurrence.id, currentWorkerName, verifySupervisorNote);
      setShowVerifyModal(false);
      setActiveOccurrence(null);
    } catch (err: any) {
      alert(`Failed to verify task: ${err.message}`);
    }
  };

  const handleConfirmReturn = async () => {
    if (!activeOccurrence) return;
    const reason = prompt('Enter rework instructions for the cleaner:', 'Please re-clean and check corners.');
    if (!reason) return;
    try {
      await returnTaskOccurrence(activeOccurrence.id, currentWorkerName, reason);
      setShowVerifyModal(false);
      setActiveOccurrence(null);
    } catch (err: any) {
      alert(`Failed to return task: ${err.message}`);
    }
  };

  const handleOpenReassignModal = (occ: TaskOccurrence) => {
    setActiveOccurrence(occ);
    setReassignName(occ.assignedTo || staffList[0]?.name || 'MD JOY HOSSEN');
    setShowReassignModal(true);
  };

  const handleConfirmReassign = async () => {
    if (!activeOccurrence || !reassignName) return;
    try {
      await reassignTaskOccurrence(activeOccurrence.id, reassignName, [reassignName], currentWorkerName);
      setShowReassignModal(false);
      setActiveOccurrence(null);
    } catch (err: any) {
      alert(`Failed to reassign task: ${err.message}`);
    }
  };

  const handleCreateWhenRequiredTask = async () => {
    if (!selectedWrTemplateId) {
      alert('Please select a When-Required task template.');
      return;
    }
    const template = activeTemplates.find(t => t.id === selectedWrTemplateId);
    if (!template) return;

    try {
      await activateWhenRequiredTask(template, wrDueDate, wrAssignee, wrNotes);
      setShowWrModal(false);
      setSelectedWrTemplateId('');
      setWrNotes('');
      alert(`Activated When-Required task: "${template.name}" for ${wrDueDate}`);
    } catch (err: any) {
      alert(`Failed to activate task: ${err.message}`);
    }
  };

  const handleCreateAdHocTask = async () => {
    if (!adHocName.trim()) {
      alert('Please enter a task name.');
      return;
    }
    try {
      await createAdHocTaskOccurrence(
        adHocName,
        adHocArea,
        adHocDueDate,
        adHocCategory,
        adHocAssignee,
        adHocNotes
      );
      setShowAdHocModal(false);
      setAdHocName('');
      setAdHocNotes('');
      alert(`Created AD-HOC task: "${adHocName}"`);
    } catch (err: any) {
      alert(`Failed to create ad-hoc task: ${err.message}`);
    }
  };

  const handleSaveNewTask = async () => {
    if (!newTaskName.trim()) {
      alert('Please enter a task name.');
      return;
    }
    const finalArea = newTaskArea === '__CUSTOM__' ? newTaskCustomArea.trim() : newTaskArea;
    if (!finalArea) {
      alert('Please enter or select an area.');
      return;
    }

    setSavingNewTask(true);
    try {
      await TaskMasterService.addNewTask({
        name: newTaskName.trim(),
        area: finalArea,
        frequency: newTaskFrequency,
        priority: newTaskPriority,
        assignedTo: newTaskAssignee,
        notes: newTaskNotes.trim(),
        description: `${newTaskName.trim()} (${finalArea})`
      }, currentWorkerName);

      triggerGlobalSyncRefresh();
      setActionSuccessNotice(`Task "${newTaskName.trim()}" created successfully and synced across all devices!`);
      setShowAddNewTaskModal(false);
      setNewTaskName('');
      setNewTaskNotes('');
      setNewTaskCustomArea('');
    } catch (err: any) {
      console.error('Error saving new task:', err);
      alert(`Failed to save task: ${err?.message || String(err)}`);
    } finally {
      setSavingNewTask(false);
    }
  };

  const handleOpenEditOccModal = (occ: TaskOccurrence) => {
    setEditingOcc(occ);
    setEditOccName(occ.name);
    setEditOccArea(occ.area);
    setEditOccDueDate(occ.dueDate);
    setEditOccDueTime(occ.dueTime || '');
    setEditOccPriority(occ.priority || 'medium');
    setEditOccAssignedTo(occ.assignedTo || '');
    setEditOccAssignedTeam(occ.assignedTeam || '');
    setEditOccSupervisorNote(occ.supervisorNote || '');
    setEditOccStatus(occ.status);
    setShowEditOccModal(true);
  };

  const handleSaveEditOccurrence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOcc) return;
    if (!editOccName.trim()) {
      alert('Task name cannot be empty.');
      return;
    }
    setSavingEditOcc(true);
    try {
      const updates: Partial<TaskOccurrence> = {
        name: editOccName.trim(),
        area: editOccArea.trim(),
        dueDate: editOccDueDate,
        dueTime: editOccDueTime.trim() || undefined,
        priority: editOccPriority,
        assignedTo: editOccAssignedTo.trim() || 'Unassigned',
        assignedTeam: editOccAssignedTeam.trim() || 'MKS General Operations',
        supervisorNote: editOccSupervisorNote.trim() || undefined,
        status: editOccStatus
      };

      await TaskMasterService.editTaskOccurrence(editingOcc.id, updates, currentWorkerName);

      // Immediate local state update
      setPersistedOccurrences(prev => ({
        ...prev,
        [editingOcc.id]: {
          ...(prev[editingOcc.id] || editingOcc),
          ...updates
        }
      }));

      setShowEditOccModal(false);
      setActionSuccessNotice(`Task "${editOccName}" updated successfully.`);
    } catch (err: any) {
      alert(`Failed to save task edits: ${err?.message || err}`);
    } finally {
      setSavingEditOcc(false);
    }
  };

  const handleSelectPredefinedAdHoc = (item: typeof PREDEFINED_ADHOC_CATALOG[0]) => {
    setAdHocName(item.name);
    setAdHocCategory(item.category);
    setAdHocArea(item.defaultArea);
  };

  // BULK COMPLETE PREVIOUS TASKS HANDLERS
  const eligiblePreviousTasks = useMemo(() => {
    if (!showBulkCompletePrevModal) return [];
    const allTemplates = mergeTemplatesWithOfficial(templates);
    return findEligiblePreviousTaskOccurrences(allTemplates, persistedOccurrences, bulkPrevLookbackDays);
  }, [showBulkCompletePrevModal, templates, persistedOccurrences, bulkPrevLookbackDays]);

  const filteredEligiblePrevTasks = useMemo(() => {
    const q = bulkPrevSearch.trim().toLowerCase();
    if (!q) return eligiblePreviousTasks;
    return eligiblePreviousTasks.filter(t =>
      (t.name || '').toLowerCase().includes(q) ||
      (t.area || '').toLowerCase().includes(q) ||
      (t.assignedTo || '').toLowerCase().includes(q) ||
      (t.dueDate || '').includes(q)
    );
  }, [eligiblePreviousTasks, bulkPrevSearch]);

  const handleOpenBulkCompletePrevModal = () => {
    const allTemplates = mergeTemplatesWithOfficial(templates);
    const list = findEligiblePreviousTaskOccurrences(allTemplates, persistedOccurrences, bulkPrevLookbackDays);
    setBulkPrevSelectedIds(list.map(o => o.id));
    setBulkPrevConfirmStep(false);
    setBulkPrevError(null);
    setBulkPrevSearch('');
    setShowBulkCompletePrevModal(true);
  };

  const handleExecuteBulkCompletePrev = async () => {
    const selectedSet = new Set(bulkPrevSelectedIds);
    const targets = eligiblePreviousTasks.filter(t => selectedSet.has(t.id));
    if (targets.length === 0) return;

    setBulkPrevExecuting(true);
    setBulkPrevError(null);
    try {
      const res = await bulkCompletePreviousTasks(targets, currentWorkerName || BRAND.supervisorName);
      setShowBulkCompletePrevModal(false);
      setBulkPrevConfirmStep(false);
      setActionSuccessNotice(
        `LEGACY BULK COMPLETION recorded for ${res.updatedCount} previous task(s) on ${res.updatedDateTime} by ${currentWorkerName}. Audit log created & dashboard refreshed.`
      );
    } catch (err: any) {
      setBulkPrevError(err?.message || 'Failed to execute bulk task completion.');
    } finally {
      setBulkPrevExecuting(false);
    }
  };

  // Export PDF Compliance Report
  const handleExportPDF = () => {
    const doc = new jsPDF('p', 'mm', 'a4');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('MKS INSTRUMENT — SOW TASK COMPLIANCE REPORT', 14, 15);
    
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Generated: ${format(new Date(), 'dd MMM yyyy, HH:mm')} | Supervisor: ${currentWorkerName}`, 14, 21);
    doc.text(`Scope / Filter: ${viewMode.toUpperCase()} | Total Tasks: ${metrics.total} | Completed: ${metrics.completed} | Overdue: ${metrics.overdue} | Rate: ${metrics.rate}%`, 14, 26);

    const tableData = filteredOccurrences.map((occ, idx) => [
      idx + 1,
      occ.sowCode || 'SOW',
      occ.area,
      occ.name,
      FREQUENCY_LABELS[occ.frequency] || occ.frequency,
      occ.dueDate,
      occ.status.toUpperCase(),
      occ.assignedTo || 'Unassigned',
      occ.completedDate ? `Completed: ${occ.completedDate}` : occ.workerNote || '-'
    ]);

    autoTable(doc, {
      head: [['#', 'Code', 'Area', 'Task Name', 'Frequency', 'Due Date', 'Status', 'Assignee', 'Remarks']],
      body: tableData,
      startY: 32,
      styles: { fontSize: 7, cellPadding: 2 },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    doc.save(`MKS_Task_Compliance_${viewMode}_${format(new Date(), 'yyyyMMdd')}.pdf`);
  };

  // Selection handlers
  const handleToggleSelectTask = (id: string) => {
    setSelectedTaskIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedTaskIds.length === filteredOccurrences.length && filteredOccurrences.length > 0) {
      setSelectedTaskIds([]);
    } else {
      setSelectedTaskIds(filteredOccurrences.map(o => o.id));
    }
  };

  const handleOpenAssignModal = (tasksToAssign?: TaskOccurrence[]) => {
    if (tasksToAssign && tasksToAssign.length > 0) {
      setModalTargetTasks(tasksToAssign);
    } else if (selectedTaskIds.length > 0) {
      const selected = currentOccurrences.filter(o => selectedTaskIds.includes(o.id));
      setModalTargetTasks(selected.length > 0 ? selected : filteredOccurrences.filter(o => selectedTaskIds.includes(o.id)));
    } else if (filteredOccurrences.length > 0) {
      setModalTargetTasks(filteredOccurrences);
    } else {
      setModalTargetTasks(currentOccurrences.slice(0, 10));
    }
    setShowBulkAssignModal(true);
  };

  const handleOpenShareModal = (tasksToShare?: TaskOccurrence[]) => {
    if (tasksToShare && tasksToShare.length > 0) {
      setModalTargetTasks(tasksToShare);
    } else if (selectedTaskIds.length > 0) {
      const selected = currentOccurrences.filter(o => selectedTaskIds.includes(o.id));
      setModalTargetTasks(selected.length > 0 ? selected : filteredOccurrences.filter(o => selectedTaskIds.includes(o.id)));
    } else if (filteredOccurrences.length > 0) {
      setModalTargetTasks(filteredOccurrences);
    } else {
      setModalTargetTasks(currentOccurrences.slice(0, 10));
    }
    setShowShareModal(true);
  };

  return (
    <div className="space-y-4 pb-24 max-w-7xl mx-auto px-2 sm:px-4">
      {/* ========================================================================= */}
      {/* 1. TOP HEADER & MOBILE HERO */}
      {/* ========================================================================= */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-lg border border-slate-800">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="bg-emerald-500/20 text-emerald-400 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-emerald-500/30 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> SOW Master Engine
              </span>
              <span className="text-xs text-slate-400">
                {activeTemplates.length} Task Templates Active
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
              Task Management System
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              MKS Instrument Scope of Work (SOW) Execution, Team Assignment & Recurrence Engine
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Primary Action 1: Assign to Team */}
            <button
              onClick={() => handleOpenAssignModal()}
              className="flex-1 sm:flex-initial text-xs bg-blue-600 hover:bg-blue-700 text-white font-bold px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition shadow-sm"
              title="Assign tasks to workers or teams"
            >
              <Users className="w-4 h-4" />
              <span>Assign to Team</span>
            </button>

            {/* Primary Action 2: One-Click Share Tasks */}
            <button
              onClick={() => handleOpenShareModal()}
              className="flex-1 sm:flex-initial text-xs bg-slate-800 hover:bg-slate-700 text-white font-bold px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition shadow-sm border border-slate-700"
              title="Share task list via WhatsApp, PDF, or Mobile Share"
            >
              <Share2 className="w-4 h-4" />
              <span>Share Tasks</span>
            </button>

            {/* Primary Action 3: + Add New Task (Directly to Cloud DB) */}
            <button
              onClick={() => setShowAddNewTaskModal(true)}
              className="flex-1 sm:flex-initial text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition shadow-sm"
              title="Add New Task to Master Database (syncs instantly across Phone & Laptop)"
            >
              <Plus className="w-4 h-4" />
              <span>+ Add Task</span>
            </button>

            {/* Primary Action 4: Controlled One-Time Bulk Complete Previous Tasks */}
            <button
              onClick={handleOpenBulkCompletePrevModal}
              className="flex-1 sm:flex-initial text-xs bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition shadow-sm"
              title="Preview and bulk complete legacy previous tasks scheduled before today"
            >
              <CheckSquare className="w-4 h-4" />
              <span>BULK COMPLETE PREVIOUS TASKS</span>
            </button>

            {/* SOW Sync / Seed Button */}
            <button
              onClick={handleSeedTaskMaster}
              disabled={seeding}
              className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2.5 rounded-xl border border-slate-700 flex items-center justify-center gap-1.5 transition font-medium"
              title="Synchronize and verify all 43 SOW tasks"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${seeding ? 'animate-spin text-emerald-400' : 'text-slate-400'}`} />
              <span className="hidden md:inline">{seeding ? 'Syncing...' : 'Sync SOW'}</span>
            </button>

            {/* Quick Action: 📅 NEXT MONTH WORK PLAN */}
            <button
              onClick={() => setViewMode('monthly_work_plan')}
              className="text-xs bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition font-bold shadow-md shadow-emerald-600/20"
              title="Open Monthly Work Plan / Advance Customer Plan"
            >
              <CalendarDays className="w-3.5 h-3.5 text-emerald-200" />
              <span>📅 Next Month Plan</span>
            </button>

            {/* Quick Action: + WR Task */}
            <button
              onClick={() => setShowWrModal(true)}
              className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition font-medium shadow-sm"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>+ WR</span>
            </button>

            {/* Quick Action: + AD-HOC Task */}
            <button
              onClick={() => setShowAdHocModal(true)}
              className="text-xs bg-amber-600 hover:bg-amber-700 text-white px-3 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition font-medium shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ AD-HOC</span>
            </button>

            {/* PDF Export */}
            <button
              onClick={handleExportPDF}
              className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 p-2.5 rounded-xl border border-slate-700 flex items-center justify-center transition"
              title="Export PDF Report"
            >
              <Download className="w-4 h-4 text-slate-300" />
            </button>
          </div>
        </div>

        {/* Action Success Toast Banner */}
        {actionSuccessNotice && (
          <div className="mt-3 bg-emerald-950/90 border border-emerald-700 text-emerald-200 text-xs p-3 rounded-xl flex items-center justify-between shadow-md">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="font-semibold">{actionSuccessNotice}</span>
            </div>
            <button onClick={() => setActionSuccessNotice(null)} className="text-emerald-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Sync Notification Notice */}
        {seedNotice && (
          <div className="mt-3 bg-emerald-950/80 border border-emerald-800 text-emerald-200 text-xs p-2.5 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{seedNotice}</span>
            </div>
            <button onClick={() => setSeedNotice(null)} className="text-emerald-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Overdue / Quarterly Alert Banner if urgent tasks pending */}
        {missedMetrics.pendingQuarterlyCount > 0 && (
          <div className="mt-3 bg-rose-950/70 border border-rose-800/80 text-rose-200 text-xs p-2.5 rounded-xl flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 animate-pulse" />
              <span>
                <strong>QUARTERLY TASK PENDING (Q{missedMetrics.currentQuarter}):</strong>{' '}
                {missedMetrics.pendingQuarterlyCount} quarterly machine scrubbing task(s) require action.
              </span>
            </div>
            <button
              onClick={() => setViewMode('quarterly_control')}
              className="bg-rose-600 hover:bg-rose-700 text-white font-medium px-2.5 py-1 rounded-lg text-xs"
            >
              View Quarterly
            </button>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* 2. NAVIGATION BAR / VIEW MODES (TOUCH-FRIENDLY PILLS) */}
      {/* ========================================================================= */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: 'today', label: 'Today', icon: Clock, badge: null },
          { id: 'monthly_work_plan', label: '📅 Monthly Work Plan', icon: CalendarDays, badge: 'Customer PDF' },
          { id: 'team_tracking', label: 'Team Status & Share', icon: Users, badge: 'Live' },
          { id: 'task_master', label: 'Task Master & SOW', icon: SlidersHorizontal, badge: `${activeTemplates.length}` },
          { id: 'monthly_control', label: 'Monthly Control', icon: CalendarDays, badge: '12-Mo' },
          { id: 'quarterly_control', label: 'Quarterly Tasks', icon: ShieldCheck, badge: missedMetrics.pendingQuarterlyCount > 0 ? `${missedMetrics.pendingQuarterlyCount}` : null },
          { id: 'two_monthly', label: 'Two Monthly', icon: CalendarRange, badge: null },
          { id: 'weekly_2x', label: 'Weekly 2x', icon: Layers, badge: null },
          { id: 'when_required', label: 'WR Tasks', icon: Zap, badge: null },
          { id: 'ad_hoc', label: 'AD-HOC', icon: Plus, badge: null },
          { id: 'history', label: 'History Logs', icon: History, badge: `${taskLogs.length}` },
          { id: 'sow_validator', label: 'SOW Validator', icon: Award, badge: '43/43' }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = viewMode === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setViewMode(tab.id as any)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition shrink-0 ${
                isActive
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-emerald-400' : 'text-slate-500'}`} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  isActive ? 'bg-emerald-500 text-slate-950' : 'bg-slate-200 text-slate-700'
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* 3. SUB-CONTROL BARS (MONTHLY SELECTOR OR QUARTERLY SELECTOR) */}
      {/* ========================================================================= */}
      {/* A. 12-Month Selector for Monthly Control */}
      {viewMode === 'monthly_control' && (
        <div className="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <CalendarDays className="w-4 h-4 text-indigo-600" />
              MONTHLY TASK CONTROL — 2026 CALENDAR
            </span>
            <span className="text-xs text-slate-500 font-medium">
              Selected: <strong className="text-indigo-600">{MONTHS_LIST[selectedMonthIdx]} 2026</strong>
            </span>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-1.5">
            {MONTHS_LIST.map((mName, idx) => {
              const isSelected = selectedMonthIdx === idx;
              const isCurrent = new Date().getMonth() === idx;
              return (
                <button
                  key={mName}
                  onClick={() => setSelectedMonthIdx(idx)}
                  className={`py-2 px-1 rounded-xl text-xs font-semibold text-center transition border ${
                    isSelected
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : isCurrent
                      ? 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="text-[11px] truncate">{mName.substring(0, 3)}</div>
                  {isCurrent && <div className="text-[8px] uppercase tracking-wider font-bold">Now</div>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* B. Quarterly Selector for Quarterly Control */}
      {viewMode === 'quarterly_control' && (
        <div className="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-rose-600" />
              QUARTERLY PERIODIC DEEP CLEANING TRACKER (Q1 – Q4)
            </span>
            <span className="text-xs text-slate-500 font-medium">
              Filter: <strong className="text-rose-600">Quarter {selectedQuarter} (2026)</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { q: 1, label: 'Q1 (Jan – Mar)', range: 'Jan, Feb, Mar' },
              { q: 2, label: 'Q2 (Apr – Jun)', range: 'Apr, May, Jun' },
              { q: 3, label: 'Q3 (Jul – Sep)', range: 'Jul, Aug, Sep' },
              { q: 4, label: 'Q4 (Oct – Dec)', range: 'Oct, Nov, Dec' }
            ].map(qItem => {
              const isSelected = selectedQuarter === qItem.q;
              const isCurrent = getQuarter(new Date()) === qItem.q;
              return (
                <button
                  key={qItem.q}
                  onClick={() => setSelectedQuarter(qItem.q)}
                  className={`p-2.5 rounded-xl text-left border transition ${
                    isSelected
                      ? 'bg-rose-600 text-white border-rose-600 shadow-sm'
                      : isCurrent
                      ? 'bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs">{qItem.label}</span>
                    {isCurrent && (
                      <span className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
                        isSelected ? 'bg-white text-rose-600' : 'bg-rose-200 text-rose-800'
                      }`}>
                        Current
                      </span>
                    )}
                  </div>
                  <div className={`text-[10px] mt-0.5 ${isSelected ? 'text-rose-100' : 'text-slate-500'}`}>
                    {qItem.range}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. PERFORMANCE SUMMARY METRICS CARDS */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 sm:gap-3">
        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Tasks</div>
          <div className="text-xl font-bold text-slate-900 mt-0.5">{metrics.total}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">In current view</div>
        </div>

        <div className="bg-white p-3 rounded-2xl border border-emerald-200 shadow-sm">
          <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">Completed</div>
          <div className="text-xl font-bold text-emerald-700 mt-0.5">{metrics.completed}</div>
          <div className="text-[10px] text-emerald-600 mt-0.5">{metrics.verified} verified</div>
        </div>

        <div className="bg-white p-3 rounded-2xl border border-amber-200 shadow-sm">
          <div className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider">Pending / Due</div>
          <div className="text-xl font-bold text-amber-700 mt-0.5">{metrics.pending + metrics.inProgress}</div>
          <div className="text-[10px] text-amber-600 mt-0.5">{metrics.inProgress} in progress</div>
        </div>

        <div className="bg-white p-3 rounded-2xl border border-rose-200 shadow-sm">
          <div className="text-[11px] font-semibold text-rose-700 uppercase tracking-wider">🔴 Overdue</div>
          <div className="text-xl font-bold text-rose-700 mt-0.5">{metrics.overdue}</div>
          <div className="text-[10px] text-rose-600 mt-0.5">Action required</div>
        </div>

        <div className="bg-white p-3 rounded-2xl border border-purple-200 shadow-sm">
          <div className="text-[11px] font-semibold text-purple-700 uppercase tracking-wider">Missed</div>
          <div className="text-xl font-bold text-purple-700 mt-0.5">{metrics.missed}</div>
          <div className="text-[10px] text-purple-600 mt-0.5">Retained in cycle</div>
        </div>

        <div className="bg-white p-3 rounded-2xl border border-indigo-200 shadow-sm">
          <div className="text-[11px] font-semibold text-indigo-700 uppercase tracking-wider">Completion %</div>
          <div className="text-xl font-bold text-indigo-700 mt-0.5">{metrics.rate}%</div>
          <div className="w-full bg-slate-100 rounded-full h-1.5 mt-1 overflow-hidden">
            <div className="bg-indigo-600 h-full rounded-full transition-all duration-300" style={{ width: `${metrics.rate}%` }} />
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 5. SEARCH & FAST FILTER CONTROLS */}
      {/* ========================================================================= */}
      <div className="bg-white rounded-2xl p-3 sm:p-4 shadow-sm border border-slate-200 space-y-3">
        {/* Search input */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Area, Task Name, Task ID, Frequency, Assignee..."
            className="w-full pl-9 pr-8 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900 text-slate-800"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Quick Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {[
            { id: 'all', label: 'All Tasks', count: metrics.total },
            { id: 'pending', label: 'Pending', count: metrics.pending + metrics.inProgress },
            { id: 'overdue', label: 'Overdue', count: metrics.overdue },
            { id: 'completed', label: 'Completed', count: metrics.completed },
            { id: 'missed', label: 'Missed', count: metrics.missed }
          ].map(p => {
            const isSel = quickFilter === p.id;
            return (
              <button
                key={p.id}
                onClick={() => setQuickFilter(p.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5 ${
                  isSel
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <span>{p.label}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                  isSel ? 'bg-emerald-400 text-slate-950 font-bold' : 'bg-slate-200 text-slate-700'
                }`}>
                  {p.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Dropdown Filters (Area, Frequency, Status) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-100">
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Filter Area</label>
            <select
              value={filterArea}
              onChange={(e) => setFilterArea(e.target.value)}
              className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
            >
              {areaOptions.map(a => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Filter Frequency</label>
            <select
              value={filterFrequency}
              onChange={(e) => setFilterFrequency(e.target.value)}
              className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
            >
              <option value="All">All Frequencies</option>
              <option value="daily">Daily</option>
              <option value="2x_daily">2 x daily</option>
              <option value="weekly">Weekly</option>
              <option value="2x_weekly">Weekly 2x</option>
              <option value="fortnightly">Fortnighty</option>
              <option value="monthly">Monthly</option>
              <option value="2_monthly">Two Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="when_required">WR (When Required)</option>
              <option value="ad_hoc">AD-HOC</option>
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase text-slate-400 block mb-1">Filter Status</label>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-medium"
            >
              <option value="All">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="overdue">Overdue</option>
              <option value="verified">Verified</option>
              <option value="returned">Returned</option>
              <option value="missed">Missed</option>
            </select>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 6. MAIN CONTENT AREA (TASK CARDS / HISTORY / VALIDATOR / TASK MASTER / TEAM TRACKING) */}
      {/* ========================================================================= */}
      {viewMode === 'team_tracking' ? (
        <TeamTrackingDashboard
          occurrences={currentOccurrences}
          staffList={staffList}
          currentSupervisor={currentWorkerName}
          onFilterByWorker={(workerName) => {
            setSearchQuery(workerName);
            setViewMode('today');
          }}
          onShareWithWorker={(workerName, tasks) => {
            handleOpenShareModal(tasks);
          }}
          onAssignToWorker={(workerName) => {
            handleOpenAssignModal();
          }}
        />
      ) : viewMode === 'monthly_work_plan' ? (
        <MonthlyWorkPlanView
          templates={activeTemplates}
          supervisorName={currentWorkerName}
          onNavigateToTaskMaster={() => setViewMode('task_master')}
        />
      ) : viewMode === 'task_master' ? (
        <TaskMasterSettings />
      ) : viewMode === 'history' ? (
        /* History View */
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-600" />
              Permanent Task Completion Audit Logs ({taskLogs.length} Records)
            </h2>
            <span className="text-xs text-slate-500">Every completion is stored permanently</span>
          </div>

          {taskLogs.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-xs">
              No historical task completion records logged yet.
            </div>
          ) : (
            <div className="space-y-2 max-h-[600px] overflow-y-auto pr-1">
              {taskLogs.map((log, idx) => (
                <div key={log.id || idx} className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">{log.taskName}</span>
                      <span className="bg-slate-200 text-slate-700 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                        {log.area}
                      </span>
                      {log.frequency && (
                        <span className="bg-indigo-100 text-indigo-800 text-[10px] font-semibold px-2 py-0.5 rounded-full">
                          {FREQUENCY_LABELS[log.frequency as ExactFrequency] || log.frequency}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Completed by <strong className="text-slate-700">{log.completedBy || log.supervisorName || 'MD JOY HOSSEN'}</strong> on {log.completedAt ? format(toDate(log.completedAt), 'dd MMM yyyy, HH:mm') : log.dueDate || 'Recent'}
                    </div>
                    {log.workerNote && (
                      <div className="text-[11px] text-slate-600 italic">
                        Note: "{log.workerNote}"
                      </div>
                    )}
                  </div>

                  <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2.5 py-1 rounded-lg shrink-0">
                    COMPLETED & LOGGED
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : viewMode === 'sow_validator' ? (
        /* SOW Master Validator View */
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-600" />
                Official SOW Master Task Compliance & Pre-Launch Validator
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Automated 20-Point Compliance Testing Engine for MKS Instrument Scope of Work
              </p>
            </div>

            <button
              onClick={handleSeedTaskMaster}
              disabled={seeding}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2 rounded-xl flex items-center gap-1.5 transition"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${seeding ? 'animate-spin' : ''}`} />
              Re-Verify Database
            </button>
          </div>

          {sowValidationResult && (
            <div className="space-y-4">
              <div className={`p-4 rounded-xl border flex items-center justify-between ${
                sowValidationResult.isValid ? 'bg-emerald-50 border-emerald-200' : 'bg-rose-50 border-rose-200'
              }`}>
                <div className="flex items-center gap-3">
                  {sowValidationResult.isValid ? (
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-8 h-8 text-rose-600 shrink-0" />
                  )}
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {sowValidationResult.isValid ? 'SOW Database 100% Compliant' : 'SOW Discrepancies Detected'}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Verified {sowValidationResult.matchedCount} of {sowValidationResult.totalSowItems} SOW tasks with exact verbatim names, zones, and frequencies.
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xl font-bold text-slate-900">{sowValidationResult.matchedCount} / {sowValidationResult.totalSowItems}</div>
                  <div className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Active Tasks</div>
                </div>
              </div>

              {/* 20-Point Test Report */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Automated 20 Pre-Launch SOW System Checks
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {sowValidationResult.testReport?.map((test: any) => (
                    <div key={test.testId} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2.5 text-xs">
                      <div className="mt-0.5">
                        {test.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-rose-600" />
                        )}
                      </div>
                      <div>
                        <div className="font-bold text-slate-900">{test.testId}: {test.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{test.details}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Task Cards List (Mobile-First Layout with Multi-Select) */
        <div className="space-y-2.5">
          {/* Multi-Selection Sticky Quick Bar */}
          <div className="bg-slate-100/90 backdrop-blur-xs p-2.5 rounded-2xl border border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={selectedTaskIds.length > 0 && selectedTaskIds.length === filteredOccurrences.length}
                onChange={handleSelectAll}
                className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                title="Select / Deselect all visible tasks"
              />
              <span className="text-xs font-bold text-slate-700">
                {selectedTaskIds.length > 0 ? (
                  <span className="text-blue-700 font-black">{selectedTaskIds.length} of {filteredOccurrences.length} Selected</span>
                ) : (
                  <span>Select All ({filteredOccurrences.length})</span>
                )}
              </span>
            </div>

            {selectedTaskIds.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleOpenAssignModal()}
                  className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Assign ({selectedTaskIds.length})</span>
                </button>
                <button
                  onClick={() => handleOpenShareModal()}
                  className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-xs transition flex items-center gap-1"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share ({selectedTaskIds.length})</span>
                </button>
                <button
                  onClick={() => setSelectedTaskIds([])}
                  className="px-2 py-1 text-slate-500 hover:text-slate-800 text-xs font-bold"
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {filteredOccurrences.length === 0 ? (
            <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 shadow-sm space-y-2">
              <CheckSquare className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-bold text-slate-700">No tasks found matching current filters</div>
              <div className="text-xs text-slate-400">
                Try switching the month/quarter view, resetting search queries, or checking today's schedule.
              </div>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setFilterArea('All');
                  setFilterStatus('All');
                  setFilterFrequency('All');
                  setQuickFilter('all');
                }}
                className="mt-2 text-xs text-indigo-600 hover:text-indigo-800 font-semibold inline-block"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            filteredOccurrences.map((occ) => {
              const freqStyle = FREQUENCY_COLORS[occ.frequency] || FREQUENCY_COLORS['monthly'];
              const statusStyle = STATUS_BADGES[occ.status] || STATUS_BADGES['pending'];
              const isOverdue = occ.status === 'overdue';
              const isCompleted = occ.status === 'completed' || occ.status === 'verified';
              const isInProgress = occ.status === 'in_progress';
              const isSelected = selectedTaskIds.includes(occ.id);

              return (
                <div
                  key={occ.id}
                  className={`bg-white rounded-2xl p-4 shadow-sm border transition ${
                    isSelected
                      ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/10'
                      : isOverdue
                      ? 'border-rose-300 bg-rose-50/20'
                      : isCompleted
                      ? 'border-emerald-200 bg-emerald-50/10'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* Top Line: Checkbox + Area & Frequency Pill & Status Badge */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Select Checkbox */}
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectTask(occ.id)}
                        className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer"
                      />

                      {/* Area Badge */}
                      <span className="bg-slate-900 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-lg flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-emerald-400" />
                        {occ.area}
                      </span>

                      {/* Frequency Badge */}
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border ${freqStyle.bg} ${freqStyle.text} ${freqStyle.border}`}>
                        {FREQUENCY_LABELS[occ.frequency] || occ.frequency}
                      </span>

                      {/* Task Type / Sow Code */}
                      {occ.sowCode && (
                        <span className="text-[10px] font-semibold text-slate-400">
                          {occ.sowCode}
                        </span>
                      )}
                    </div>

                    {/* Status Badge */}
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-xl flex items-center gap-1.5 border ${statusStyle.bg} ${statusStyle.text} ${statusStyle.border}`}>
                      <span className={`w-2 h-2 rounded-full ${statusStyle.dot} ${isOverdue ? 'animate-ping' : ''}`} />
                      {STATUS_LABELS[occ.status]?.toUpperCase() || occ.status.toUpperCase()}
                    </span>
                  </div>

                  {/* Middle Line: Task Name & Details */}
                  <div className="mt-2.5 pl-6 sm:pl-0">
                    <h3 
                      onClick={() => handleOpenEditOccModal(occ)}
                      className="text-sm sm:text-base font-bold text-slate-900 hover:text-blue-600 cursor-pointer flex items-center gap-1.5 group w-fit"
                      title="Click to edit task details"
                    >
                      <span className="group-hover:underline">{occ.name}</span>
                      <Edit3 className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 shrink-0" />
                    </h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
                      <span className="flex items-center gap-1">
                        <CalendarIcon className="w-3.5 h-3.5 text-slate-400" />
                        Due: <strong className={isOverdue ? 'text-rose-600' : 'text-slate-700'}>{occ.dueDate}</strong>
                        {occ.dueTime && <span className="text-blue-600 font-bold">@ {occ.dueTime}</span>}
                        {occ.dueSlot && <span className="text-slate-400">({occ.dueSlot})</span>}
                      </span>

                      <span className="flex items-center gap-1">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        Assigned: <strong className="text-slate-700">{occ.assignedTo || 'Unassigned'}</strong>
                      </span>

                      {occ.assignedTeam && occ.assignedTeam !== 'MKS General Operations' && (
                        <span className="flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-indigo-400" />
                          Team: <strong className="text-indigo-700">{occ.assignedTeam}</strong>
                        </span>
                      )}
                    </div>

                    {/* Notes / Worker Remarks */}
                    {occ.workerNote && (
                      <div className="mt-2 text-xs bg-slate-50 p-2 rounded-xl text-slate-600 flex items-start gap-1.5 border border-slate-100">
                        <MessageSquare className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span>Worker Note: <em>"{occ.workerNote}"</em></span>
                      </div>
                    )}

                    {occ.supervisorNote && (
                      <div className="mt-1.5 text-xs bg-amber-50 p-2 rounded-xl text-amber-800 flex items-start gap-1.5 border border-amber-200">
                        <ShieldCheck className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                        <span>Supervisor: <em>"{occ.supervisorNote}"</em></span>
                      </div>
                    )}
                  </div>

                  {/* Bottom Line: Touch-Optimized Mobile Action Buttons */}
                  <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {/* Edit this task */}
                      <button
                        onClick={() => handleOpenEditOccModal(occ)}
                        className="text-xs text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 rounded-lg transition font-bold flex items-center gap-1 border border-blue-200 cursor-pointer"
                        title="Edit task name, area, due date, assigned worker or notes"
                      >
                        <Edit3 className="w-3 h-3 text-blue-600" />
                        <span>Edit</span>
                      </button>

                      {/* One-Click Assign this task */}
                      <button
                        onClick={() => handleOpenAssignModal([occ])}
                        className="text-xs text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg transition font-bold flex items-center gap-1"
                        title="Assign this task"
                      >
                        <Users className="w-3 h-3" />
                        Assign
                      </button>

                      {/* One-Click Share this task */}
                      <button
                        onClick={() => handleOpenShareModal([occ])}
                        className="text-xs text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 rounded-lg transition font-bold flex items-center gap-1"
                        title="Share this task"
                      >
                        <Share2 className="w-3 h-3" />
                        Share
                      </button>

                      {/* Reassign cleaner */}
                      <button
                        onClick={() => handleOpenReassignModal(occ)}
                        className="text-xs text-slate-500 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg transition font-medium"
                      >
                        Reassign
                      </button>

                      {/* Service Card Navigator if available */}
                      {onNavigateToServiceCard && (
                        <button
                          onClick={() => onNavigateToServiceCard(occ)}
                          className="text-xs text-indigo-600 hover:text-indigo-800 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 rounded-lg transition font-medium"
                        >
                          Service Card
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      {/* Start button for pending tasks */}
                      {!isCompleted && !isInProgress && (
                        <button
                          onClick={() => handleStartTask(occ)}
                          className="flex-1 sm:flex-initial text-xs bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold px-3 py-2 rounded-xl transition flex items-center justify-center gap-1"
                        >
                          <Play className="w-3.5 h-3.5 text-blue-600" />
                          <span>Start</span>
                        </button>
                      )}

                      {/* One-Tap Complete button */}
                      {!isCompleted ? (
                        <button
                          onClick={() => handleOpenCompleteModal(occ)}
                          className={`flex-1 sm:flex-initial text-xs text-white font-bold px-4 py-2 rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm ${
                            isOverdue
                              ? 'bg-rose-600 hover:bg-rose-700'
                              : 'bg-emerald-600 hover:bg-emerald-700'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                          <span>Complete</span>
                        </button>
                      ) : (
                        /* Supervisor Verification buttons */
                        <div className="flex items-center gap-1.5 w-full sm:w-auto">
                          {occ.status !== 'verified' && (
                            <>
                              <button
                                onClick={() => handleOpenVerifyModal(occ)}
                                className="flex-1 sm:flex-initial text-xs bg-purple-600 hover:bg-purple-700 text-white font-bold px-3 py-2 rounded-xl transition flex items-center justify-center gap-1"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Verify</span>
                              </button>
                              <button
                                onClick={handleConfirmReturn}
                                className="text-xs bg-amber-100 hover:bg-amber-200 text-amber-800 font-bold px-2.5 py-2 rounded-xl transition"
                                title="Return for rework"
                              >
                                Return
                              </button>
                            </>
                          )}
                          <span className="text-[11px] text-emerald-700 font-bold flex items-center gap-1 ml-1">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            Done ({occ.completedDate ? occ.completedDate.split(' ')[0] : 'Recent'})
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Floating Bottom Selection Bar */}
      {selectedTaskIds.length > 0 && (
        <motion.div
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 20, opacity: 0 }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center justify-between gap-3 max-w-lg w-[94%] sm:w-auto"
        >
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs font-black text-white whitespace-nowrap">
              {selectedTaskIds.length} {selectedTaskIds.length === 1 ? 'Task' : 'Tasks'} Selected
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => handleOpenAssignModal()}
              className="px-3 py-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-sm"
            >
              <Users className="w-3.5 h-3.5" />
              <span>ASSIGN</span>
            </button>
            <button
              onClick={() => handleOpenShareModal()}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-black transition flex items-center gap-1.5 shadow-sm"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>SHARE</span>
            </button>
            <button
              onClick={() => setSelectedTaskIds([])}
              className="text-xs text-slate-400 hover:text-white px-2 py-1 font-bold"
            >
              Clear
            </button>
          </div>
        </motion.div>
      )}

      {/* ========================================================================= */}
      {/* TEAM TASK ASSIGNMENT MODAL */}
      {/* ========================================================================= */}
      <TaskAssignmentModal
        isOpen={showBulkAssignModal}
        onClose={() => setShowBulkAssignModal(false)}
        selectedTasks={modalTargetTasks}
        staffList={staffList}
        currentSupervisor={currentWorkerName}
        onAssignedSuccessfully={(updatedCount) => {
          setSelectedTaskIds([]);
          setActionSuccessNotice(`Successfully assigned ${updatedCount} ${updatedCount === 1 ? 'task' : 'tasks'}!`);
          setTimeout(() => setActionSuccessNotice(null), 4000);
        }}
      />

      {/* ========================================================================= */}
      {/* ONE-CLICK TASK SHARING MODAL */}
      {/* ========================================================================= */}
      <TaskShareModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        selectedTasks={modalTargetTasks}
        currentSupervisor={currentWorkerName}
      />

      {/* ========================================================================= */}
      {/* MODAL 1: ONE-TAP TASK COMPLETION MODAL */}
      {/* ========================================================================= */}
      {showCompleteModal && activeOccurrence && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-xs">
          <motion.div
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 50, opacity: 0 }}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-emerald-600 tracking-wider">
                  One-Tap Task Completion
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {activeOccurrence.name}
                </h3>
              </div>
              <button
                onClick={() => setShowCompleteModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="bg-slate-50 p-3 rounded-xl text-xs space-y-1 text-slate-600">
                <div>Area: <strong className="text-slate-900">{activeOccurrence.area}</strong></div>
                <div>Frequency: <strong className="text-slate-900">{FREQUENCY_LABELS[activeOccurrence.frequency] || activeOccurrence.frequency}</strong></div>
                <div>Due Date: <strong className="text-slate-900">{activeOccurrence.dueDate}</strong></div>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Completed By (Worker / Team)
                </label>
                <select
                  value={completeWorkerName}
                  onChange={(e) => setCompleteWorkerName(e.target.value)}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-medium"
                >
                  {staffList.map(s => (
                    <option key={s.id} value={s.name}>{s.name} ({s.role || 'Staff'})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Quick Completion Notes
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {WORKER_QUICK_NOTES.map(note => (
                    <button
                      key={note}
                      type="button"
                      onClick={() => setCompleteWorkerNote(note)}
                      className={`text-[11px] px-2.5 py-1 rounded-lg border transition ${
                        completeWorkerNote === note
                          ? 'bg-slate-900 text-white border-slate-900 font-medium'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {note}
                    </button>
                  ))}
                </div>
                <textarea
                  value={completeWorkerNote}
                  onChange={(e) => setCompleteWorkerNote(e.target.value)}
                  rows={2}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                  placeholder="Enter custom remarks or chemical notes..."
                />
              </div>

              <div className="bg-emerald-50 border border-emerald-200 p-2.5 rounded-xl text-emerald-800 text-[11px]">
                ⚡ <strong>Recurrence Engine:</strong> Marking this task completed will automatically calculate and schedule the next occurrence for this recurring SOW template.
              </div>
            </div>

            <div className="pt-2 flex items-center gap-2">
              <button
                onClick={() => setShowCompleteModal(false)}
                className="flex-1 py-2.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold transition"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmComplete}
                className="flex-2 py-2.5 text-xs text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl font-bold transition flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Check className="w-4 h-4" />
                <span>Confirm & Advance Recurrence</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: SUPERVISOR VERIFICATION MODAL */}
      {/* ========================================================================= */}
      {showVerifyModal && activeOccurrence && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-purple-600" />
                Supervisor Quality Verification
              </h3>
              <button onClick={() => setShowVerifyModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-xl text-slate-600">
                Task: <strong className="text-slate-900">{activeOccurrence.name}</strong> ({activeOccurrence.area})
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Supervisor Inspection Note</label>
                <textarea
                  value={verifySupervisorNote}
                  onChange={(e) => setVerifySupervisorNote(e.target.value)}
                  rows={2}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl"
                  placeholder="e.g. Inspected and verified clean to SOW standards."
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setShowVerifyModal(false)}
                className="flex-1 py-2 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmVerify}
                className="flex-2 py-2 text-xs text-white bg-purple-600 hover:bg-purple-700 rounded-xl font-bold flex items-center justify-center gap-1"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Verify Task</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: REASSIGN CLEANER MODAL */}
      {/* ========================================================================= */}
      {showReassignModal && activeOccurrence && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white w-full max-w-md rounded-2xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-slate-700" />
                Reassign Task
              </h3>
              <button onClick={() => setShowReassignModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-xl text-slate-600">
                Task: <strong className="text-slate-900">{activeOccurrence.name}</strong> ({activeOccurrence.area})
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Select Cleaner / Team</label>
                <select
                  value={reassignName}
                  onChange={(e) => setReassignName(e.target.value)}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-medium"
                >
                  <option value="MKS Cleaning Team">MKS Cleaning Team (General)</option>
                  {staffList.map(s => (
                    <option key={s.id} value={s.name}>{s.name} ({s.role || 'Staff'})</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setShowReassignModal(false)}
                className="flex-1 py-2 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReassign}
                className="flex-2 py-2 text-xs text-white bg-slate-900 hover:bg-slate-800 rounded-xl font-bold flex items-center justify-center gap-1"
              >
                <UserCheck className="w-4 h-4" />
                <span>Save Assignment</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: ACTIVATE WHEN REQUIRED (WR) TASK MODAL */}
      {/* ========================================================================= */}
      {showWrModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-xs">
          <motion.div
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-indigo-600 tracking-wider">
                  On-Demand Activation
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  + Activate When Required (WR) Task
                </h3>
              </div>
              <button onClick={() => setShowWrModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Select SOW When-Required Template
                </label>
                <select
                  value={selectedWrTemplateId}
                  onChange={(e) => setSelectedWrTemplateId(e.target.value)}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-medium"
                >
                  <option value="">-- Choose SOW Template --</option>
                  {activeTemplates
                    .filter(t => t.frequency === 'when_required')
                    .map(t => (
                      <option key={t.id} value={t.id}>
                        [{t.area}] {t.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Due Date</label>
                  <input
                    type="date"
                    value={wrDueDate}
                    onChange={(e) => setWrDueDate(e.target.value)}
                    className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Assignee</label>
                  <select
                    value={wrAssignee}
                    onChange={(e) => setWrAssignee(e.target.value)}
                    className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  >
                    <option value="MKS Cleaning Team">MKS Cleaning Team</option>
                    {staffList.map(s => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Supervisor Work Instructions</label>
                <textarea
                  value={wrNotes}
                  onChange={(e) => setWrNotes(e.target.value)}
                  rows={2}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl"
                  placeholder="Special instructions, spot location, or chemical to use..."
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setShowWrModal(false)}
                className="flex-1 py-2.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateWhenRequiredTask}
                className="flex-2 py-2.5 text-xs text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl font-bold flex items-center justify-center gap-1 shadow-sm"
              >
                <Zap className="w-4 h-4" />
                <span>Activate SOW Task</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: CREATE AD-HOC TASK MODAL (PREDEFINED CATALOG & CUSTOM) */}
      {/* ========================================================================= */}
      {showAdHocModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop-blur-xs">
          <motion.div
            initial={{ y: 50, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-amber-600 tracking-wider">
                  Special Work Order
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  + Create AD-HOC Cleaning Task
                </h3>
              </div>
              <button onClick={() => setShowAdHocModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {/* Predefined templates quick picker */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  1-Click Predefined AD-HOC Tasks (Optional)
                </label>
                <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto p-1 bg-slate-50 rounded-xl border border-slate-200">
                  {PREDEFINED_ADHOC_CATALOG.map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSelectPredefinedAdHoc(item)}
                      className={`text-[10px] px-2 py-1 rounded-lg border transition ${
                        adHocName === item.name
                          ? 'bg-amber-600 text-white border-amber-600 font-bold'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                      }`}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Task Name *</label>
                <input
                  type="text"
                  value={adHocName}
                  onChange={(e) => setAdHocName(e.target.value)}
                  placeholder="e.g. Air freshener refills replacement"
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Area / Location</label>
                  <select
                    value={adHocArea}
                    onChange={(e) => setAdHocArea(e.target.value)}
                    className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  >
                    {OFFICIAL_SOW_AREAS.map(a => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Due Date</label>
                  <input
                    type="date"
                    value={adHocDueDate}
                    onChange={(e) => setAdHocDueDate(e.target.value)}
                    className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Category</label>
                  <input
                    type="text"
                    value={adHocCategory}
                    onChange={(e) => setAdHocCategory(e.target.value)}
                    className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Assignee</label>
                  <select
                    value={adHocAssignee}
                    onChange={(e) => setAdHocAssignee(e.target.value)}
                    className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  >
                    <option value="MKS Cleaning Team">MKS Cleaning Team</option>
                    {staffList.map(s => (
                      <option key={s.id} value={s.name}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Remarks / Details</label>
                <textarea
                  value={adHocNotes}
                  onChange={(e) => setAdHocNotes(e.target.value)}
                  rows={2}
                  className="w-full text-xs p-2 bg-slate-50 border border-slate-200 rounded-xl"
                  placeholder="Special instructions or safety notes..."
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => setShowAdHocModal(false)}
                className="flex-1 py-2.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateAdHocTask}
                className="flex-2 py-2.5 text-xs text-white bg-amber-600 hover:bg-amber-700 rounded-xl font-bold flex items-center justify-center gap-1 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>Save AD-HOC Task</span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 9. ADD NEW TASK MODAL (SYNCED MASTER DATABASE) */}
      {/* ========================================================================= */}
      {showAddNewTaskModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b pb-3 border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Add New Task</h3>
                  <p className="text-[11px] text-slate-500">
                    Saves to Master Database and immediately syncs across Phone and Laptop
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowAddNewTaskModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {/* Task Name */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Task Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newTaskName}
                  onChange={(e) => setNewTaskName(e.target.value)}
                  placeholder="e.g. Glass Panel Cleaning"
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                />
              </div>

              {/* Area */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Area <span className="text-rose-500">*</span>
                </label>
                <select
                  value={newTaskArea}
                  onChange={(e) => setNewTaskArea(e.target.value)}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                >
                  <option value="Main Lobby">Main Lobby</option>
                  <option value="PRODUCTION">PRODUCTION</option>
                  <option value="OFFICE">OFFICE</option>
                  <option value="SURROUNDING">SURROUNDING</option>
                  <option value="CANTEEN">CANTEEN</option>
                  <option value="SURROUNDING / PRODUCTION">SURROUNDING / PRODUCTION</option>
                  <option value="TOILETS">TOILETS</option>
                  <option value="__CUSTOM__">+ Custom Area...</option>
                </select>
                {newTaskArea === '__CUSTOM__' && (
                  <input
                    type="text"
                    value={newTaskCustomArea}
                    onChange={(e) => setNewTaskCustomArea(e.target.value)}
                    placeholder="Enter custom area name (e.g. Warehouse B)"
                    className="mt-2 w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  />
                )}
              </div>

              {/* Frequency & Priority */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Frequency</label>
                  <select
                    value={newTaskFrequency}
                    onChange={(e) => setNewTaskFrequency(e.target.value as ExactFrequency)}
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  >
                    <option value="daily">Daily</option>
                    <option value="2x_daily">2 x Daily</option>
                    <option value="weekly">Weekly</option>
                    <option value="2x_weekly">Weekly 2x</option>
                    <option value="fortnightly">Fortnightly</option>
                    <option value="monthly">Monthly</option>
                    <option value="2_monthly">Two Monthly</option>
                    <option value="quarterly">Quarterly</option>
                    <option value="when_required">When Required</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Priority</label>
                  <select
                    value={newTaskPriority}
                    onChange={(e) => setNewTaskPriority(e.target.value)}
                    className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              {/* Assignee */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Default Assignee</label>
                <select
                  value={newTaskAssignee}
                  onChange={(e) => setNewTaskAssignee(e.target.value)}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                >
                  <option value="MKS Cleaning Team">MKS Cleaning Team (All Workers)</option>
                  {staffList.map(s => (
                    <option key={s.id} value={s.name}>{s.name} ({s.role || 'Cleaner'})</option>
                  ))}
                </select>
              </div>

              {/* Remarks / Details */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Instructions / Description</label>
                <textarea
                  value={newTaskNotes}
                  onChange={(e) => setNewTaskNotes(e.target.value)}
                  rows={2}
                  className="w-full text-xs p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium"
                  placeholder="Specific instructions, chemicals, or machine required..."
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddNewTaskModal(false)}
                disabled={savingNewTask}
                className="flex-1 py-2.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNewTask}
                disabled={savingNewTask}
                className="flex-2 py-2.5 text-xs text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl font-bold flex items-center justify-center gap-1.5 shadow-sm transition disabled:opacity-50"
              >
                {savingNewTask ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Saving to Cloud...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Save Task & Sync</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* EDIT TASK OCCURRENCE MODAL */}
      {showEditOccModal && editingOcc && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider flex items-center gap-1">
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Task Occurrence Details
                </span>
                <h3 className="text-base font-black text-slate-900 mt-0.5">{editingOcc.name}</h3>
                <p className="text-xs text-slate-500">{editingOcc.area}</p>
              </div>
              <button 
                onClick={() => setShowEditOccModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditOccurrence} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Task Name *</label>
                <input
                  type="text"
                  required
                  value={editOccName}
                  onChange={(e) => setEditOccName(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Area / Location *</label>
                <input
                  type="text"
                  required
                  list="sow-areas-list-edit-occ"
                  value={editOccArea}
                  onChange={(e) => setEditOccArea(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                <datalist id="sow-areas-list-edit-occ">
                  {OFFICIAL_SOW_AREAS.map(a => <option key={a} value={a} />)}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Due Date *</label>
                  <input
                    type="date"
                    required
                    value={editOccDueDate}
                    onChange={(e) => setEditOccDueDate(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Time / Shift</label>
                  <input
                    type="time"
                    value={editOccDueTime}
                    onChange={(e) => setEditOccDueTime(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Status</label>
                  <select
                    value={editOccStatus}
                    onChange={(e) => setEditOccStatus(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                    <option value="verified">Verified</option>
                    <option value="returned">Returned</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Priority</label>
                  <select
                    value={editOccPriority}
                    onChange={(e) => setEditOccPriority(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="low">Low Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="high">High Priority</option>
                    <option value="critical">Critical / Urgent</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Assigned Cleaner</label>
                  <select
                    value={editOccAssignedTo}
                    onChange={(e) => setEditOccAssignedTo(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="Unassigned">Unassigned</option>
                    <option value="MKS Cleaning Team">MKS Cleaning Team (All)</option>
                    {staffList.map(s => (
                      <option key={s.id} value={s.name}>{s.name} ({s.role || 'Cleaner'})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Operational Team</label>
                  <input
                    type="text"
                    placeholder="e.g. Hygiene Squad"
                    value={editOccAssignedTeam}
                    onChange={(e) => setEditOccAssignedTeam(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Supervisor Instructions / Notes</label>
                <textarea
                  rows={2}
                  value={editOccSupervisorNote}
                  onChange={(e) => setEditOccSupervisorNote(e.target.value)}
                  placeholder="Special instructions, chemicals, safety equipment or notes..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowEditOccModal(false)}
                  disabled={savingEditOcc}
                  className="flex-1 py-2.5 text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEditOcc}
                  className="flex-2 py-2.5 text-xs text-white bg-blue-600 hover:bg-blue-700 rounded-xl font-bold flex items-center justify-center gap-1.5 shadow-sm transition disabled:opacity-50"
                >
                  {savingEditOcc ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>Save & Update Task</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* BULK COMPLETE PREVIOUS TASKS — PREVIEW & CONTROLLED AUDIT MODAL           */}
      {/* ========================================================================= */}
      {showBulkCompletePrevModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl max-w-3xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh]"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black uppercase tracking-wider">
                    One-Time Controlled Action
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    Cutoff: &lt; {getSystemToday()} (MYT)
                  </span>
                </div>
                <h3 className="text-lg font-black text-slate-900 mt-1">
                  Bulk Complete Previous Tasks
                </h3>
                <p className="text-xs text-slate-500">
                  Preview eligible uncompleted tasks scheduled before today. Future, archived, and completed tasks are excluded.
                </p>
              </div>
              <button
                onClick={() => !bulkPrevExecuting && setShowBulkCompletePrevModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Policy Notice */}
            <div className="mt-3 p-3 rounded-2xl bg-slate-900 text-slate-100 text-xs space-y-1">
              <p className="font-bold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                LEGACY BULK COMPLETION AUDIT POLICY
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                For legacy tasks whose historical completion timestamp is unavailable, records will be marked{' '}
                <strong className="text-white">LEGACY BULK COMPLETION</strong> with today&apos;s update date ({getSystemToday()}) and responsible user ({currentWorkerName}). Historical completion dates are never fabricated, and original task names, areas, frequencies, and assigned workers are preserved.
              </p>
            </div>

            {/* Lookback, Search, Select All Controls */}
            <div className="mt-3 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between">
              <div className="flex items-center gap-2 flex-1">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bulkPrevSearch}
                    onChange={(e) => setBulkPrevSearch(e.target.value)}
                    placeholder="Filter eligible tasks by name, area, date, or cleaner..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <select
                  value={bulkPrevLookbackDays}
                  onChange={(e) => {
                    const days = Number(e.target.value);
                    setBulkPrevLookbackDays(days);
                    const allTpls = mergeTemplatesWithOfficial(templates);
                    const nextList = findEligiblePreviousTaskOccurrences(allTpls, persistedOccurrences, days);
                    setBulkPrevSelectedIds(nextList.map(o => o.id));
                  }}
                  className="px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700"
                >
                  <option value={14}>Last 14 Days</option>
                  <option value={30}>Last 30 Days</option>
                  <option value={60}>Last 60 Days</option>
                  <option value={90}>Last 90 Days</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (bulkPrevSelectedIds.length === eligiblePreviousTasks.length && eligiblePreviousTasks.length > 0) {
                      setBulkPrevSelectedIds([]);
                    } else {
                      setBulkPrevSelectedIds(eligiblePreviousTasks.map(t => t.id));
                    }
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition"
                >
                  {bulkPrevSelectedIds.length === eligiblePreviousTasks.length && eligiblePreviousTasks.length > 0
                    ? 'Deselect All'
                    : `Select All (${eligiblePreviousTasks.length})`}
                </button>
                <span className="text-xs font-mono font-bold text-blue-700 bg-blue-50 px-2.5 py-2 rounded-xl border border-blue-200">
                  {bulkPrevSelectedIds.length} Selected
                </span>
              </div>
            </div>

            {bulkPrevError && (
              <div className="mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {bulkPrevError}
              </div>
            )}

            {/* Eligible Task Preview List */}
            <div className="mt-3 flex-1 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-slate-50/40">
              {filteredEligiblePrevTasks.length === 0 ? (
                <div className="p-8 text-center text-slate-500 text-xs">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="font-bold text-slate-800">No eligible previous tasks remaining</p>
                  <p className="mt-1">All previous tasks within the selected window are already completed, verified, or archived.</p>
                </div>
              ) : (
                filteredEligiblePrevTasks.map((occ) => {
                  const checked = bulkPrevSelectedIds.includes(occ.id);
                  return (
                    <label
                      key={occ.id}
                      className={`flex items-start gap-3 p-3 cursor-pointer transition hover:bg-white ${
                        checked ? 'bg-blue-50/50' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setBulkPrevSelectedIds(prev =>
                            prev.includes(occ.id) ? prev.filter(id => id !== occ.id) : [...prev, occ.id]
                          );
                        }}
                        className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-xs font-bold text-slate-900">{occ.name}</span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                              {occ.dueDate}
                            </span>
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-rose-100 text-rose-700">
                              {occ.status}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mt-1">
                          <span>Area: <strong className="text-slate-700">{occ.area}</strong></span>
                          <span>Freq: <strong className="text-slate-700">{FREQUENCY_LABELS[occ.frequency] || occ.frequency}</strong></span>
                          <span>Worker: <strong className="text-slate-700">{occ.assignedTo || 'MKS Cleaning Team'}</strong></span>
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            {/* Confirmation & Action Footer */}
            <div className="mt-4 pt-3 border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              {bulkPrevConfirmStep ? (
                <>
                  <div className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>
                      Confirm marking {bulkPrevSelectedIds.length} previous task(s) as LEGACY BULK COMPLETION?
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkPrevExecuting}
                      onClick={() => setBulkPrevConfirmStep(false)}
                      className="px-4 py-2.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={bulkPrevExecuting || bulkPrevSelectedIds.length === 0}
                      onClick={handleExecuteBulkCompletePrev}
                      className="px-5 py-2.5 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                    >
                      {bulkPrevExecuting ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Updating Tasks...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Confirm Bulk Completion ({bulkPrevSelectedIds.length})</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[11px] text-slate-500">
                    Audit record logs task count, updated timestamp, user, previous status, and task IDs.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBulkCompletePrevModal(false)}
                      className="px-4 py-2.5 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={bulkPrevSelectedIds.length === 0}
                      onClick={() => setBulkPrevConfirmStep(true)}
                      className="px-5 py-2.5 text-xs font-black text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl flex items-center gap-1.5 shadow-sm disabled:opacity-50"
                    >
                      <CheckSquare className="w-4 h-4" />
                      <span>Proceed to Confirmation ({bulkPrevSelectedIds.length})</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
