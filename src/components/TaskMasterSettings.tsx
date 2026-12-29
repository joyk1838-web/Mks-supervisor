import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  Plus,
  Edit2,
  Copy,
  Archive,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Filter,
  SlidersHorizontal,
  Calendar,
  Layers,
  Users,
  Shield,
  History,
  FileText,
  Sparkles,
  ChevronRight,
  X,
  Check,
  Building2,
  Tag,
  ArrowRight,
  ShieldAlert,
  Info,
  CalendarRange,
  Zap,
  RefreshCw
} from 'lucide-react';
import { format } from 'date-fns';
import {
  TaskTemplate,
  TaskOccurrence,
  ExactFrequency,
  CustomFrequencyRule,
  TaskPriority,
  TaskAuditLog,
  FREQUENCY_LABELS,
  FREQUENCY_COLORS,
  FREQUENCY_SHORT_LABELS,
  PRIORITY_BADGES
} from '../types/taskMaster';
import {
  TaskMasterService,
  seedOfficialMksTaskMaster,
  mergeTemplatesWithOfficial
} from '../services/taskMasterService';
import {
  subscribeToCollection,
  setDocument,
  updateDocument,
  deleteDocument
} from '../services/db';
import { BRAND } from '../constants/brand';
import { OFFICIAL_SOW_AREAS } from '../constants/mksSowTasks';

interface TaskMasterSettingsProps {
  onBack?: () => void;
}

type SubTab = 'task_master' | 'frequencies' | 'areas' | 'categories' | 'assignment' | 'audit_logs';

export default function TaskMasterSettings({ onBack }: TaskMasterSettingsProps) {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('task_master');

  // Firestore State
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [auditLogs, setAuditLogs] = useState<TaskAuditLog[]>([]);
  const [staffList, setStaffList] = useState<{ id: string; name: string; role?: string }[]>([]);
  const [areaList, setAreaList] = useState<string[]>(OFFICIAL_SOW_AREAS);
  const [categoryList, setCategoryList] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [reseedLoading, setReseedLoading] = useState(false);
  const [feedbackNotice, setFeedbackNotice] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterArea, setFilterArea] = useState<string>('All');
  const [filterFrequency, setFilterFrequency] = useState<string>('All');
  const [filterCategory, setFilterCategory] = useState<string>('All');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive' | 'archived'>('active');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  // Selected Template for Edit / Duplicate / Delete / History
  const [selectedTemplate, setSelectedTemplate] = useState<TaskTemplate | null>(null);
  const [templateHistory, setTemplateHistory] = useState<TaskOccurrence[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deleteHistoryCount, setDeleteHistoryCount] = useState<number | null>(null);

  // Form States
  const [taskForm, setTaskForm] = useState<{
    name: string;
    area: string;
    customArea?: string;
    category: string;
    customCategory?: string;
    frequency: ExactFrequency;
    customInterval: number;
    customUnit: 'days' | 'weeks' | 'months';
    customLabel: string;
    priority: TaskPriority;
    assignedTo: string;
    assignedTeam: string;
    startDate: string;
    notes: string;
    isActive: boolean;
  }>({
    name: '',
    area: 'PRODUCTION',
    category: 'General Routine',
    frequency: 'weekly',
    customInterval: 10,
    customUnit: 'days',
    customLabel: 'Every 10 Days',
    priority: 'medium',
    assignedTo: 'MKS Cleaning Team',
    assignedTeam: 'MKS General Operations',
    startDate: format(new Date(), 'yyyy-MM-dd'),
    notes: '',
    isActive: true
  });

  // New Area & Category Input states
  const [newAreaInput, setNewAreaInput] = useState('');
  const [newCategoryInput, setNewCategoryInput] = useState('');

  // Bulk Assignment State
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [bulkAssignee, setBulkAssignee] = useState('MKS Cleaning Team');

  // Load Data
  useEffect(() => {
    const unsubTemplates = TaskMasterService.subscribeToTemplates((data) => {
      setTemplates(data);
      setLoading(false);
    });

    const unsubAudit = subscribeToCollection('taskAuditLogs', (data) => {
      const sorted = (data as TaskAuditLog[]).sort((a, b) => {
        const tA = a.timestamp?.seconds || 0;
        const tB = b.timestamp?.seconds || 0;
        return tB - tA;
      });
      setAuditLogs(sorted);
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
    });

    TaskMasterService.getAreas().then(setAreaList);
    TaskMasterService.getCategories().then(setCategoryList);

    return () => {
      unsubTemplates();
      unsubAudit();
      unsubStaff();
    };
  }, []);

  // Show transient notice helper
  const showNotice = (type: 'success' | 'error' | 'info', message: string) => {
    setFeedbackNotice({ type, message });
    setTimeout(() => setFeedbackNotice(null), 5000);
  };

  // Seed / Reseed Master Database
  const handleReseed = async () => {
    if (!window.confirm('Sync with official MKS SOW Master Database? Existing completed logs will NOT be lost.')) return;
    setReseedLoading(true);
    try {
      const res = await seedOfficialMksTaskMaster();
      showNotice('success', `Master SOW synchronized successfully (${res.seededTemplatesCount} total templates active).`);
    } catch (err: any) {
      showNotice('error', `Failed to sync: ${err.message}`);
    } finally {
      setReseedLoading(false);
    }
  };

  // Filtered Templates
  const mergedTemplates = useMemo(() => {
    return mergeTemplatesWithOfficial(templates);
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    return mergedTemplates.filter((tpl) => {
      // Status Filter
      if (filterStatus === 'active' && (tpl.isActive === false || tpl.isArchived)) return false;
      if (filterStatus === 'inactive' && (tpl.isActive !== false || tpl.isArchived)) return false;
      if (filterStatus === 'archived' && !tpl.isArchived) return false;

      // Area Filter
      if (filterArea !== 'All' && tpl.area !== filterArea) return false;

      // Frequency Filter
      if (filterFrequency !== 'All' && tpl.frequency !== filterFrequency) return false;

      // Category Filter
      if (filterCategory !== 'All' && tpl.category !== filterCategory) return false;

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = tpl.name?.toLowerCase().includes(q);
        const matchesArea = tpl.area?.toLowerCase().includes(q);
        const matchesId = tpl.id?.toLowerCase().includes(q);
        const matchesSow = tpl.sowCode?.toLowerCase().includes(q);
        const matchesCategory = tpl.category?.toLowerCase().includes(q);
        const matchesAssignee = tpl.defaultAssignedTo?.toLowerCase().includes(q);
        if (!matchesName && !matchesArea && !matchesId && !matchesSow && !matchesCategory && !matchesAssignee) {
          return false;
        }
      }

      return true;
    });
  }, [templates, filterStatus, filterArea, filterFrequency, filterCategory, searchQuery]);

  // Open Add Modal
  const openAddModal = () => {
    setTaskForm({
      name: '',
      area: areaList[0] || 'PRODUCTION',
      category: categoryList[0] || 'General Routine',
      frequency: 'weekly',
      customInterval: 10,
      customUnit: 'days',
      customLabel: 'Every 10 Days',
      priority: 'medium',
      assignedTo: staffList[0]?.name || 'MKS Cleaning Team',
      assignedTeam: 'MKS General Operations',
      startDate: format(new Date(), 'yyyy-MM-dd'),
      notes: '',
      isActive: true
    });
    setShowAddModal(true);
  };

  // Open Edit Modal
  const openEditModal = (tpl: TaskTemplate) => {
    setSelectedTemplate(tpl);
    setTaskForm({
      name: tpl.name,
      area: tpl.area,
      category: tpl.category || 'General Routine',
      frequency: tpl.frequency,
      customInterval: tpl.customFrequency?.interval || 10,
      customUnit: tpl.customFrequency?.unit || 'days',
      customLabel: tpl.customFrequency?.customLabel || 'Every 10 Days',
      priority: tpl.priority || 'medium',
      assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
      assignedTeam: tpl.assignedTeam || 'MKS General Operations',
      startDate: tpl.startDate || format(new Date(), 'yyyy-MM-dd'),
      notes: tpl.notes || tpl.description || '',
      isActive: tpl.isActive !== false
    });
    setShowEditModal(true);
  };

  // Open Duplicate Modal
  const openDuplicateModal = (tpl: TaskTemplate) => {
    setSelectedTemplate(tpl);
    setTaskForm({
      name: `${tpl.name} (Copy)`,
      area: tpl.area,
      category: tpl.category || 'General Routine',
      frequency: tpl.frequency,
      customInterval: tpl.customFrequency?.interval || 10,
      customUnit: tpl.customFrequency?.unit || 'days',
      customLabel: tpl.customFrequency?.customLabel || 'Every 10 Days',
      priority: tpl.priority || 'medium',
      assignedTo: tpl.defaultAssignedTo || 'MKS Cleaning Team',
      assignedTeam: tpl.assignedTeam || 'MKS General Operations',
      startDate: format(new Date(), 'yyyy-MM-dd'),
      notes: tpl.notes || '',
      isActive: true
    });
    setShowDuplicateModal(true);
  };

  // Open Delete Check Modal
  const openDeleteModal = async (tpl: TaskTemplate) => {
    setSelectedTemplate(tpl);
    setDeleteHistoryCount(null);
    setShowDeleteModal(true);
    const count = await TaskMasterService.getTaskHistoryCount(tpl.id);
    setDeleteHistoryCount(count);
  };

  // Open History Modal
  const openHistoryModal = async (tpl: TaskTemplate) => {
    setSelectedTemplate(tpl);
    setShowHistoryModal(true);
    setHistoryLoading(true);
    const history = await TaskMasterService.getTemplateHistory(tpl.id);
    setTemplateHistory(history);
    setHistoryLoading(false);
  };

  // Save New Task
  const handleSaveNewTask = async () => {
    if (!taskForm.name.trim()) {
      showNotice('error', 'Please enter a task name.');
      return;
    }
    try {
      const finalArea = taskForm.customArea ? taskForm.customArea.trim() : taskForm.area;
      const finalCat = taskForm.customCategory ? taskForm.customCategory.trim() : taskForm.category;

      let customFrequencyRule: CustomFrequencyRule | undefined;
      if (taskForm.frequency === 'custom') {
        customFrequencyRule = {
          interval: Number(taskForm.customInterval) || 1,
          unit: taskForm.customUnit,
          customLabel: taskForm.customLabel || `Every ${taskForm.customInterval} ${taskForm.customUnit}`
        };
      }

      await TaskMasterService.addNewTask(
        {
          name: taskForm.name,
          area: finalArea,
          category: finalCat,
          frequency: taskForm.frequency,
          customFrequency: customFrequencyRule,
          priority: taskForm.priority,
          assignedTo: taskForm.assignedTo,
          assignedTeam: taskForm.assignedTeam,
          startDate: taskForm.startDate,
          notes: taskForm.notes,
          isActive: taskForm.isActive
        },
        BRAND.supervisorName
      );

      // Auto-add new custom area/category if any
      if (taskForm.customArea) {
        await TaskMasterService.addArea(taskForm.customArea, BRAND.supervisorName);
        TaskMasterService.getAreas().then(setAreaList);
      }
      if (taskForm.customCategory) {
        await TaskMasterService.addCategory(taskForm.customCategory, BRAND.supervisorName);
        TaskMasterService.getCategories().then(setCategoryList);
      }

      showNotice('success', `Task "${taskForm.name}" created successfully!`);
      setShowAddModal(false);
    } catch (err: any) {
      showNotice('error', `Failed to create task: ${err.message}`);
    }
  };

  // Save Edited Task
  const handleSaveEditTask = async () => {
    if (!selectedTemplate) return;
    if (!taskForm.name.trim()) {
      showNotice('error', 'Task name cannot be empty.');
      return;
    }
    try {
      let customFrequencyRule: CustomFrequencyRule | undefined;
      if (taskForm.frequency === 'custom') {
        customFrequencyRule = {
          interval: Number(taskForm.customInterval) || 1,
          unit: taskForm.customUnit,
          customLabel: taskForm.customLabel || `Every ${taskForm.customInterval} ${taskForm.customUnit}`
        };
      }

      await TaskMasterService.editTaskTemplate(
        selectedTemplate.id,
        {
          name: taskForm.name.trim(),
          area: taskForm.area.trim(),
          category: taskForm.category.trim(),
          frequency: taskForm.frequency,
          customFrequency: customFrequencyRule,
          priority: taskForm.priority,
          defaultAssignedTo: taskForm.assignedTo,
          assignedTeam: taskForm.assignedTeam,
          notes: taskForm.notes,
          isActive: taskForm.isActive
        },
        BRAND.supervisorName
      );

      showNotice('success', `Task "${taskForm.name}" updated successfully.`);
      setShowEditModal(false);
    } catch (err: any) {
      showNotice('error', `Failed to update task: ${err.message}`);
    }
  };

  // Save Duplicate Task
  const handleSaveDuplicateTask = async () => {
    if (!selectedTemplate) return;
    try {
      let customFrequencyRule: CustomFrequencyRule | undefined;
      if (taskForm.frequency === 'custom') {
        customFrequencyRule = {
          interval: Number(taskForm.customInterval) || 1,
          unit: taskForm.customUnit,
          customLabel: taskForm.customLabel || `Every ${taskForm.customInterval} ${taskForm.customUnit}`
        };
      }

      await TaskMasterService.duplicateTask(
        selectedTemplate.id,
        {
          newName: taskForm.name.trim(),
          newArea: taskForm.area.trim(),
          newAssignee: taskForm.assignedTo,
          newFrequency: taskForm.frequency,
          newCustomFrequency: customFrequencyRule,
          newPriority: taskForm.priority
        },
        BRAND.supervisorName
      );

      showNotice('success', `Cloned new task "${taskForm.name}" successfully.`);
      setShowDuplicateModal(false);
    } catch (err: any) {
      showNotice('error', `Failed to duplicate task: ${err.message}`);
    }
  };

  // Archive Task
  const handleArchiveTask = async (tpl: TaskTemplate) => {
    try {
      await TaskMasterService.archiveTask(tpl.id, BRAND.supervisorName);
      showNotice('info', `Task "${tpl.name}" archived. Historical logs remain preserved.`);
    } catch (err: any) {
      showNotice('error', `Failed to archive: ${err.message}`);
    }
  };

  // Restore Task
  const handleRestoreTask = async (tpl: TaskTemplate) => {
    try {
      await TaskMasterService.restoreTask(tpl.id, BRAND.supervisorName);
      showNotice('success', `Task "${tpl.name}" restored to active schedule.`);
    } catch (err: any) {
      showNotice('error', `Failed to restore: ${err.message}`);
    }
  };

  // Toggle Active
  const handleToggleActive = async (tpl: TaskTemplate) => {
    try {
      const nextState = !tpl.isActive;
      await TaskMasterService.toggleActive(tpl.id, nextState, BRAND.supervisorName);
      showNotice('info', `Task "${tpl.name}" ${nextState ? 'activated' : 'deactivated'}.`);
    } catch (err: any) {
      showNotice('error', `Failed to toggle active: ${err.message}`);
    }
  };

  // Confirm Delete
  const handleConfirmDelete = async () => {
    if (!selectedTemplate) return;
    try {
      const result = await TaskMasterService.deleteTaskSafe(selectedTemplate.id, BRAND.supervisorName);
      if (result.success) {
        showNotice('success', result.message);
        setShowDeleteModal(false);
      } else {
        showNotice('error', result.message);
      }
    } catch (err: any) {
      showNotice('error', `Delete error: ${err.message}`);
    }
  };

  // Add Area
  const handleAddArea = async () => {
    if (!newAreaInput.trim()) return;
    try {
      await TaskMasterService.addArea(newAreaInput.trim(), BRAND.supervisorName);
      const updated = await TaskMasterService.getAreas();
      setAreaList(updated);
      setNewAreaInput('');
      showNotice('success', `Area "${newAreaInput.trim()}" added to operational database.`);
    } catch (err: any) {
      showNotice('error', `Failed to add area: ${err.message}`);
    }
  };

  // Add Category
  const handleAddCategory = async () => {
    if (!newCategoryInput.trim()) return;
    try {
      await TaskMasterService.addCategory(newCategoryInput.trim(), BRAND.supervisorName);
      const updated = await TaskMasterService.getCategories();
      setCategoryList(updated);
      setNewCategoryInput('');
      showNotice('success', `Category "${newCategoryInput.trim()}" created.`);
    } catch (err: any) {
      showNotice('error', `Failed to add category: ${err.message}`);
    }
  };

  // Bulk Assignment
  const handleBulkAssign = async () => {
    if (selectedTaskIds.length === 0) {
      showNotice('error', 'Select at least one task to reassign.');
      return;
    }
    try {
      for (const id of selectedTaskIds) {
        await TaskMasterService.editTaskTemplate(id, { defaultAssignedTo: bulkAssignee }, BRAND.supervisorName);
      }
      showNotice('success', `Assigned ${selectedTaskIds.length} tasks to ${bulkAssignee}.`);
      setSelectedTaskIds([]);
    } catch (err: any) {
      showNotice('error', `Bulk assignment failed: ${err.message}`);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-blue-950 text-white p-6 md:p-8 rounded-[32px] shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-blue-500/20 text-blue-300 rounded-full text-xs font-bold uppercase tracking-wider">
              <Shield className="w-3.5 h-3.5" />
              SOW Task Engine & Database
            </div>
            <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">Task Master Management</h2>
            <p className="text-slate-300 text-xs md:text-sm max-w-2xl leading-relaxed">
              Supervise and configure all cleaning tasks, custom recurring schedules, operational zones, categories, and staff assignments without code changes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleReseed}
              disabled={reseedLoading}
              className="px-4 py-3 bg-slate-800/80 hover:bg-slate-700 text-slate-200 rounded-2xl text-xs font-bold flex items-center gap-2 border border-slate-700 transition-all disabled:opacity-50"
              title="Resynchronize SOW master templates"
            >
              <RefreshCw className={`w-4 h-4 ${reseedLoading ? 'animate-spin' : ''}`} />
              Sync Official SOW
            </button>
            <button
              onClick={openAddModal}
              className="px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-2xl text-xs font-bold flex items-center gap-2 shadow-lg shadow-blue-600/30 transition-all hover:scale-105 active:scale-95"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              Add New Task
            </button>
          </div>
        </div>

        {/* Sub Navigation Bar */}
        <div className="mt-6 pt-4 border-t border-slate-800 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {[
            { id: 'task_master', label: 'Task Master', icon: Layers, count: templates.length },
            { id: 'frequencies', label: 'Frequencies', icon: CalendarRange, count: Object.keys(FREQUENCY_LABELS).length },
            { id: 'areas', label: 'Areas / Zones', icon: Building2, count: areaList.length },
            { id: 'categories', label: 'Categories', icon: Tag, count: categoryList.length },
            { id: 'assignment', label: 'Team Assignment', icon: Users, count: staffList.length },
            { id: 'audit_logs', label: 'Audit Trail', icon: History, count: auditLogs.length }
          ].map((tab) => {
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSubTab(tab.id as SubTab)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-white text-slate-900 shadow-md'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <tab.icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                    isActive ? 'bg-slate-900 text-white' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Transient Feedback Notification */}
      <AnimatePresence>
        {feedbackNotice && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={`p-4 rounded-2xl flex items-center justify-between shadow-lg text-xs font-bold ${
              feedbackNotice.type === 'success'
                ? 'bg-emerald-600 text-white shadow-emerald-600/20'
                : feedbackNotice.type === 'error'
                ? 'bg-rose-600 text-white shadow-rose-600/20'
                : 'bg-blue-600 text-white shadow-blue-600/20'
            }`}
          >
            <div className="flex items-center gap-2">
              {feedbackNotice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              <span>{feedbackNotice.message}</span>
            </div>
            <button onClick={() => setFeedbackNotice(null)} className="p-1 hover:bg-white/20 rounded-lg">
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* SUB-VIEW 1: TASK MASTER DATABASE */}
      {activeSubTab === 'task_master' && (
        <div className="space-y-6">
          {/* Filter & Search Bar */}
          <div className="bg-white p-5 rounded-3xl border border-slate-100 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by task name, area, ID (e.g. TM-1001), category, assignee..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-11 pr-4 py-3 bg-slate-50 border-none rounded-2xl text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-600"
                />
                {searchQuery && (
                  <button onClick={() => setSearchQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Status Filter Buttons */}
              <div className="flex bg-slate-100 p-1 rounded-2xl shrink-0">
                {[
                  { id: 'active', label: 'Active Tasks' },
                  { id: 'inactive', label: 'Inactive' },
                  { id: 'archived', label: 'Archived' },
                  { id: 'all', label: 'All' }
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setFilterStatus(st.id as any)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                      filterStatus === st.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Dropdown Filters */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Filter by Area</label>
                <select
                  value={filterArea}
                  onChange={(e) => setFilterArea(e.target.value)}
                  className="w-full py-2.5 px-3 bg-slate-50 rounded-xl font-bold text-slate-700 border-none appearance-none"
                >
                  <option value="All">All Operational Areas ({areaList.length})</option>
                  {areaList.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Filter by Frequency</label>
                <select
                  value={filterFrequency}
                  onChange={(e) => setFilterFrequency(e.target.value)}
                  className="w-full py-2.5 px-3 bg-slate-50 rounded-xl font-bold text-slate-700 border-none appearance-none"
                >
                  <option value="All">All Frequencies</option>
                  {Object.entries(FREQUENCY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Filter by Category</label>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="w-full py-2.5 px-3 bg-slate-50 rounded-xl font-bold text-slate-700 border-none appearance-none"
                >
                  <option value="All">All Categories ({categoryList.length})</option>
                  {categoryList.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Results Counter & Bulk Controls */}
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 px-2">
            <span>Showing <strong className="text-slate-800">{filteredTemplates.length}</strong> master tasks</span>
            <div className="flex items-center gap-2">
              {filteredTemplates.length > 0 && (
                <button
                  onClick={() => {
                    if (selectedTaskIds.length === filteredTemplates.length) setSelectedTaskIds([]);
                    else setSelectedTaskIds(filteredTemplates.map(t => t.id));
                  }}
                  className="text-blue-600 hover:text-blue-700"
                >
                  {selectedTaskIds.length === filteredTemplates.length ? 'Deselect All' : 'Select All Filtered'}
                </button>
              )}
            </div>
          </div>

          {/* Task Card Grid (Mobile-First) */}
          {loading ? (
            <div className="py-20 text-center">
              <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-xs font-bold text-slate-400">Loading Task Master...</p>
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="bg-white p-12 rounded-3xl text-center border border-dashed border-slate-200 space-y-3">
              <Layers className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-bold text-slate-700">No tasks match your current filter.</p>
              <p className="text-xs text-slate-400">Adjust your search, change the status filter, or add a new task.</p>
              <button
                onClick={openAddModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold mt-2"
              >
                <Plus className="w-4 h-4" />
                Add New Task
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredTemplates.map((tpl) => {
                const freqColor = FREQUENCY_COLORS[tpl.frequency] || FREQUENCY_COLORS.weekly;
                const priorityBadge = PRIORITY_BADGES[tpl.priority || 'medium'];
                const isSelected = selectedTaskIds.includes(tpl.id);

                return (
                  <motion.div
                    key={tpl.id}
                    layout
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`bg-white rounded-3xl p-5 border transition-all flex flex-col justify-between shadow-xs hover:shadow-md relative ${
                      tpl.isArchived
                        ? 'border-slate-200 bg-slate-50/70 opacity-75'
                        : isSelected
                        ? 'border-blue-500 ring-2 ring-blue-500/20'
                        : 'border-slate-100'
                    }`}
                  >
                    {/* Top Row: Task ID & Status Badges */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) setSelectedTaskIds([...selectedTaskIds, tpl.id]);
                              else setSelectedTaskIds(selectedTaskIds.filter(id => id !== tpl.id));
                            }}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-[11px] font-mono font-black text-slate-400 bg-slate-100 px-2 py-0.5 rounded-lg">
                            {tpl.id}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {tpl.isArchived ? (
                            <span className="px-2 py-0.5 bg-slate-200 text-slate-600 rounded-md text-[10px] font-bold">
                              Archived
                            </span>
                          ) : !tpl.isActive ? (
                            <span className="px-2 py-0.5 bg-amber-100 text-amber-800 rounded-md text-[10px] font-bold">
                              Inactive
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md text-[10px] font-bold">
                              Active
                            </span>
                          )}

                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${priorityBadge.bg} ${priorityBadge.text}`}>
                            {(tpl.priority || 'medium').toUpperCase()}
                          </span>
                        </div>
                      </div>

                      {/* Area & Name */}
                      <div>
                        <div className="flex items-center gap-1 text-[11px] font-extrabold text-blue-700 uppercase tracking-wide">
                          <Building2 className="w-3 h-3" />
                          <span>{tpl.area}</span>
                        </div>
                        <h4 className="font-extrabold text-slate-900 text-sm md:text-base leading-snug mt-0.5 line-clamp-2">
                          {tpl.name}
                        </h4>
                      </div>

                      {/* Metadata Pills */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <span className={`px-2.5 py-1 rounded-xl text-[10px] font-black ${freqColor.bg} ${freqColor.text} border ${freqColor.border}`}>
                          {tpl.frequency === 'custom' && tpl.customFrequency?.customLabel
                            ? tpl.customFrequency.customLabel
                            : FREQUENCY_LABELS[tpl.frequency] || tpl.frequency}
                        </span>
                        <span className="px-2.5 py-1 rounded-xl text-[10px] font-bold bg-slate-100 text-slate-700">
                          {tpl.category || 'General Routine'}
                        </span>
                      </div>

                      {/* Assigned & Schedule Details */}
                      <div className="p-3 bg-slate-50 rounded-2xl text-[11px] space-y-1 font-medium text-slate-600">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Assigned:</span>
                          <span className="font-bold text-slate-800">{tpl.defaultAssignedTo || 'MKS Cleaning Team'}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Next Due:</span>
                          <span className="font-bold text-blue-700 font-mono">{tpl.nextDueDate || 'On-Demand'}</span>
                        </div>
                        {tpl.lastCompletedDate && (
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="text-slate-400">Last Completed:</span>
                            <span className="text-emerald-700 font-bold">{tpl.lastCompletedDate}</span>
                          </div>
                        )}
                        {tpl.modifiedBy && (
                          <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-200/60 text-slate-400">
                            <span>Modified by:</span>
                            <span className="text-slate-600 font-semibold truncate max-w-[120px]">{tpl.modifiedBy}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Bottom Action Controls */}
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditModal(tpl)}
                          className="p-2 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1"
                          title="Edit Task Settings"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Edit</span>
                        </button>
                        <button
                          onClick={() => openDuplicateModal(tpl)}
                          className="p-2 bg-slate-100 hover:bg-purple-50 hover:text-purple-600 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1"
                          title="Duplicate Task"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Clone</span>
                        </button>
                        <button
                          onClick={() => openHistoryModal(tpl)}
                          className="p-2 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-600 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1"
                          title="View Completion History"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Logs</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {tpl.isArchived ? (
                          <button
                            onClick={() => handleRestoreTask(tpl)}
                            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <button
                            onClick={() => handleArchiveTask(tpl)}
                            className="p-2 bg-slate-100 hover:bg-amber-50 hover:text-amber-700 text-slate-600 rounded-xl text-xs font-bold"
                            title="Archive Task (Preserves all history)"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}

                        <button
                          onClick={() => openDeleteModal(tpl)}
                          className="p-2 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-400 rounded-xl text-xs font-bold"
                          title="Delete unused task"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-VIEW 2: FREQUENCY MANAGEMENT */}
      {activeSubTab === 'frequencies' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Standard & Custom Frequency Master</h3>
            <p className="text-xs text-slate-500">
              The frequency engine automatically calculates recurring schedules, next due dates, and projections across weekly and monthly reports.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              {[
                { key: 'daily', name: 'Daily', rule: '+1 Day auto recurrence', desc: 'Routine high-touch daily clean' },
                { key: '2x_daily', name: '2× Daily', rule: '2 slots per day (Morning & Afternoon)', desc: 'Heavy traffic areas & washrooms' },
                { key: 'weekly', name: 'Weekly', rule: '+7 Days from completion / scheduled day', desc: 'Standard deep clean cycle' },
                { key: '2x_weekly', name: 'Weekly 2×', rule: '2 distinct slots (Early week & Late week)', desc: 'High standard SOW routine' },
                { key: 'fortnightly', name: 'Fortnightly', rule: '+14 Days recurrence (Every 2 weeks)', desc: 'Window high dusting & vent sanitization' },
                { key: 'monthly', name: 'Monthly', rule: '+1 Month deep scheduled pass', desc: 'Intensive scrubbing & machine wash' },
                { key: '2_monthly', name: 'Two Monthly', rule: '+2 Months (60 Days)', desc: 'Heavy floor burnishing & high facade' },
                { key: 'quarterly', name: 'Quarterly', rule: '+3 Months (Q1, Q2, Q3, Q4 target)', desc: 'Full mechanical & deep stripping' },
                { key: 'half_yearly', name: 'Half-Yearly', rule: '+6 Months (Twice per year)', desc: 'High glass & structure inspection' },
                { key: 'yearly', name: 'Yearly', rule: '+12 Months (Annual contract requirement)', desc: 'Annual deep facility overhaul' },
                { key: 'when_required', name: 'When Required (WR)', rule: 'Manual on-demand trigger only', desc: 'Activated when needed by client' },
                { key: 'custom', name: 'Custom Interval', rule: 'Every N Days / Weeks / Months', desc: 'Configured per task (e.g. Every 10 Days, Every 3 Weeks)' }
              ].map((freq) => {
                const color = FREQUENCY_COLORS[freq.key as ExactFrequency] || FREQUENCY_COLORS.weekly;
                const count = templates.filter(t => t.frequency === freq.key && t.isActive !== false && !t.isArchived).length;

                return (
                  <div key={freq.key} className="p-5 rounded-2xl border border-slate-100 bg-slate-50/60 flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-lg text-xs font-black ${color.bg} ${color.text}`}>
                          {freq.name}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400 bg-white px-2 py-0.5 rounded border border-slate-200">
                          {freq.key}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-800">{freq.rule}</p>
                      <p className="text-[11px] text-slate-500">{freq.desc}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <span className="text-xl font-extrabold text-slate-900">{count}</span>
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Tasks</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW 3: AREA / ZONE MANAGEMENT */}
      {activeSubTab === 'areas' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Operational Areas & Zones</h3>
              <p className="text-xs text-slate-500">
                Manage all facility locations. Changes sync automatically across Task Master, Checklists, and Reports.
              </p>
            </div>

            {/* Add Area Input */}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Enter new area / zone name (e.g. BUILDING 3 - CLEANROOM 4B)..."
                value={newAreaInput}
                onChange={(e) => setNewAreaInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddArea()}
                className="flex-1 px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
              />
              <button
                onClick={handleAddArea}
                className="px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Area
              </button>
            </div>

            {/* Areas List */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2">
              {areaList.map((area) => {
                const count = templates.filter(t => t.area === area && !t.isArchived).length;
                return (
                  <div key={area} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-white rounded-xl text-blue-600 shadow-2xs">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">{area}</p>
                        <p className="text-[10px] text-slate-400">{count} Master Tasks</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW 4: CATEGORY MANAGEMENT */}
      {activeSubTab === 'categories' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Task Categories</h3>
              <p className="text-xs text-slate-500">
                Organize tasks by operational scope, specialty chemicals, and service types.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Enter new category (e.g. Cleanroom ESD Floor Scrubbing)..."
                value={newCategoryInput}
                onChange={(e) => setNewCategoryInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddCategory()}
                className="flex-1 px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
              />
              <button
                onClick={handleAddCategory}
                className="px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold flex items-center gap-1 shrink-0"
              >
                <Plus className="w-4 h-4" />
                Add Category
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2">
              {categoryList.map((cat) => {
                const count = templates.filter(t => t.category === cat && !t.isArchived).length;
                return (
                  <div key={cat} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-white rounded-xl text-purple-600 shadow-2xs">
                        <Tag className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900">{cat}</p>
                        <p className="text-[10px] text-slate-400">{count} Master Tasks</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW 5: TEAM & WORKER ASSIGNMENT */}
      {activeSubTab === 'assignment' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-6">
            <div>
              <h3 className="text-lg font-bold text-slate-900">Task Assignment & Staff Roster</h3>
              <p className="text-xs text-slate-500">
                Bulk assign tasks to service workers or operational teams.
              </p>
            </div>

            {/* Bulk Assignment Bar */}
            <div className="p-5 bg-blue-50 rounded-2xl border border-blue-100 flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="space-y-1 text-center md:text-left">
                <p className="font-bold text-blue-900 text-xs">
                  {selectedTaskIds.length > 0
                    ? `${selectedTaskIds.length} Task(s) Selected for Reassignment`
                    : 'Select tasks in the Task Master tab to perform bulk assignment'}
                </p>
                <p className="text-[11px] text-blue-700">Choose a worker or team below and apply to all selected tasks.</p>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto">
                <select
                  value={bulkAssignee}
                  onChange={(e) => setBulkAssignee(e.target.value)}
                  className="px-4 py-2.5 bg-white rounded-xl text-xs font-bold text-slate-800 border border-blue-200"
                >
                  <option value="MKS Cleaning Team">MKS Cleaning Team (Default)</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.name}>{s.name} ({s.role || 'Cleaner'})</option>
                  ))}
                </select>
                <button
                  onClick={handleBulkAssign}
                  disabled={selectedTaskIds.length === 0}
                  className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shrink-0 shadow-sm"
                >
                  Apply Assignment
                </button>
              </div>
            </div>

            {/* Staff List Summary */}
            <div className="space-y-3">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-400">Registered Cleaning Personnel</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {staffList.map((staff) => {
                  const count = templates.filter(t => t.defaultAssignedTo === staff.name && !t.isArchived).length;
                  return (
                    <div key={staff.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-xs">
                          {staff.name.charAt(0)}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900">{staff.name}</p>
                          <p className="text-[10px] text-slate-400 font-medium">{staff.role || 'Service Worker'}</p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 bg-white rounded-lg text-[11px] font-black text-blue-700 border border-slate-200">
                        {count} tasks
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-VIEW 6: AUDIT TRAIL LOGS */}
      {activeSubTab === 'audit_logs' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Task Master Audit Trail</h3>
                <p className="text-xs text-slate-500">
                  Permanent modification log tracking who changed what, previous values, new values, dates, and times.
                </p>
              </div>
              <span className="px-3 py-1 bg-slate-100 text-slate-700 rounded-full text-xs font-bold">
                {auditLogs.length} total events
              </span>
            </div>

            {auditLogs.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs font-bold">
                No audit entries recorded yet. Modifications made to the Task Master will appear here.
              </div>
            ) : (
              <div className="space-y-3 pt-2">
                {auditLogs.map((log) => (
                  <div key={log.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                          log.action === 'CREATE' ? 'bg-emerald-100 text-emerald-800' :
                          log.action === 'CHANGE_FREQUENCY' ? 'bg-purple-100 text-purple-800' :
                          log.action === 'ARCHIVE' ? 'bg-amber-100 text-amber-800' :
                          log.action === 'RESTORE' ? 'bg-blue-100 text-blue-800' :
                          log.action === 'DELETE' ? 'bg-rose-100 text-rose-800' :
                          'bg-slate-200 text-slate-800'
                        }`}>
                          {log.action}
                        </span>
                        <strong className="text-slate-800">{log.taskName}</strong>
                        {log.area && <span className="text-slate-400">({log.area})</span>}
                      </div>

                      <p className="text-slate-600">{log.details}</p>

                      {log.previousValue && log.newValue && (
                        <p className="text-[11px] font-mono text-slate-500 bg-white p-2 rounded-lg border border-slate-200 inline-block">
                          <span className="text-rose-600 line-through mr-2">{log.previousValue}</span>
                          <ArrowRight className="inline w-3 h-3 text-slate-400 mx-1" />
                          <span className="text-emerald-700 font-bold ml-1">{log.newValue}</span>
                        </p>
                      )}
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      <span className="text-[11px] font-bold text-slate-700 block">{log.changedBy}</span>
                      <span className="text-[10px] text-slate-400 block font-mono">
                        {log.formattedDate} {log.formattedTime}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: ADD NEW TASK */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-5 shadow-2xl border border-slate-100 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-lg text-slate-900">Add New Master Task</h3>
                <p className="text-xs text-slate-400">Creates a new recurring SOW or custom task</p>
              </div>
              <button onClick={() => setShowAddModal(false)} className="p-2 hover:bg-slate-100 rounded-full text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Task Name *</label>
                <input
                  type="text"
                  placeholder="e.g. High Level Window Glass Polishing"
                  value={taskForm.name}
                  onChange={(e) => setTaskForm({ ...taskForm, name: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-900 border-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Operational Area *</label>
                  <select
                    value={taskForm.area}
                    onChange={(e) => setTaskForm({ ...taskForm, area: e.target.value, customArea: '' })}
                    className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                  >
                    {areaList.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                    <option value="__NEW__">+ Add Custom Area</option>
                  </select>
                  {taskForm.area === '__NEW__' && (
                    <input
                      type="text"
                      placeholder="Type new area name..."
                      value={taskForm.customArea || ''}
                      onChange={(e) => setTaskForm({ ...taskForm, customArea: e.target.value })}
                      className="w-full mt-2 px-4 py-2.5 bg-blue-50 rounded-xl text-xs font-bold text-blue-900 border border-blue-200"
                    />
                  )}
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Category *</label>
                  <select
                    value={taskForm.category}
                    onChange={(e) => setTaskForm({ ...taskForm, category: e.target.value, customCategory: '' })}
                    className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                  >
                    {categoryList.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                    <option value="__NEW__">+ Add Custom Category</option>
                  </select>
                  {taskForm.category === '__NEW__' && (
                    <input
                      type="text"
                      placeholder="Type new category..."
                      value={taskForm.customCategory || ''}
                      onChange={(e) => setTaskForm({ ...taskForm, customCategory: e.target.value })}
                      className="w-full mt-2 px-4 py-2.5 bg-purple-50 rounded-xl text-xs font-bold text-purple-900 border border-purple-200"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Frequency *</label>
                <select
                  value={taskForm.frequency}
                  onChange={(e) => setTaskForm({ ...taskForm, frequency: e.target.value as ExactFrequency })}
                  className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-900 border-none"
                >
                  {Object.entries(FREQUENCY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>

              {/* Custom Interval Builder */}
              {taskForm.frequency === 'custom' && (
                <div className="p-4 bg-fuchsia-50 rounded-2xl border border-fuchsia-200 space-y-3">
                  <p className="text-xs font-bold text-fuchsia-900">Custom Recurrence Rule</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] font-bold text-fuchsia-700">Interval</label>
                      <input
                        type="number"
                        min={1}
                        value={taskForm.customInterval}
                        onChange={(e) => setTaskForm({ ...taskForm, customInterval: parseInt(e.target.value) || 1 })}
                        className="w-full px-3 py-2 bg-white rounded-xl text-xs font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-fuchsia-700">Unit</label>
                      <select
                        value={taskForm.customUnit}
                        onChange={(e) => setTaskForm({ ...taskForm, customUnit: e.target.value as any })}
                        className="w-full px-3 py-2 bg-white rounded-xl text-xs font-bold text-slate-800"
                      >
                        <option value="days">Days</option>
                        <option value="weeks">Weeks</option>
                        <option value="months">Months</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-fuchsia-700">Display Label</label>
                    <input
                      type="text"
                      placeholder="e.g. Every 10 Days"
                      value={taskForm.customLabel}
                      onChange={(e) => setTaskForm({ ...taskForm, customLabel: e.target.value })}
                      className="w-full px-3 py-2 bg-white rounded-xl text-xs font-bold text-slate-800"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Priority</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskPriority })}
                    className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                  >
                    <option value="low">Low Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="high">High Priority</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Assigned Worker / Team</label>
                  <select
                    value={taskForm.assignedTo}
                    onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                    className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                  >
                    <option value="MKS Cleaning Team">MKS Cleaning Team (Default)</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.name}>{s.name} ({s.role || 'Cleaner'})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Start Date / Initial Schedule</label>
                <input
                  type="date"
                  value={taskForm.startDate}
                  onChange={(e) => setTaskForm({ ...taskForm, startDate: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-900 border-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Special Instructions / Worker Notes</label>
                <textarea
                  rows={2}
                  placeholder="Optional cleaning notes or chemical instructions..."
                  value={taskForm.notes}
                  onChange={(e) => setTaskForm({ ...taskForm, notes: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-medium text-slate-900 border-none"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNewTask}
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-lg shadow-blue-600/30"
              >
                Save Master Task
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL 2: EDIT TASK */}
      {showEditModal && selectedTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-5 shadow-2xl border border-slate-100 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-lg text-slate-900">Edit Task Master</h3>
                <p className="text-xs text-slate-400">
                  Past completed history will NOT be modified. Changes apply only to future schedules.
                </p>
              </div>
              <button onClick={() => setShowEditModal(false)} className="p-2 hover:bg-slate-100 rounded-full text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Task Name *</label>
                <input
                  type="text"
                  value={taskForm.name}
                  onChange={(e) => setTaskForm({ ...taskForm, name: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-900 border-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Area / Location</label>
                  <select
                    value={taskForm.area}
                    onChange={(e) => setTaskForm({ ...taskForm, area: e.target.value })}
                    className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                  >
                    {areaList.map((a) => (
                      <option key={a} value={a}>{a}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Category</label>
                  <select
                    value={taskForm.category}
                    onChange={(e) => setTaskForm({ ...taskForm, category: e.target.value })}
                    className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                  >
                    {categoryList.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Frequency</label>
                <select
                  value={taskForm.frequency}
                  onChange={(e) => setTaskForm({ ...taskForm, frequency: e.target.value as ExactFrequency })}
                  className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-900 border-none"
                >
                  {Object.entries(FREQUENCY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                {selectedTemplate.frequency !== taskForm.frequency && (
                  <p className="text-[11px] text-purple-700 font-bold mt-1 bg-purple-50 p-2 rounded-xl border border-purple-100">
                    Frequency will change from {FREQUENCY_LABELS[selectedTemplate.frequency]} to {FREQUENCY_LABELS[taskForm.frequency]}. An audit record will be logged.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Priority</label>
                  <select
                    value={taskForm.priority}
                    onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as TaskPriority })}
                    className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                  >
                    <option value="low">Low Priority</option>
                    <option value="medium">Medium Priority</option>
                    <option value="high">High Priority</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Assigned Worker</label>
                  <select
                    value={taskForm.assignedTo}
                    onChange={(e) => setTaskForm({ ...taskForm, assignedTo: e.target.value })}
                    className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                  >
                    <option value="MKS Cleaning Team">MKS Cleaning Team (Default)</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.name}>{s.name} ({s.role || 'Cleaner'})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between p-4 bg-slate-50 rounded-2xl border border-slate-100">
                <div>
                  <p className="text-xs font-bold text-slate-800">Task Active Status</p>
                  <p className="text-[10px] text-slate-400">Inactive tasks do not generate recurring occurrences</p>
                </div>
                <input
                  type="checkbox"
                  checked={taskForm.isActive}
                  onChange={(e) => setTaskForm({ ...taskForm, isActive: e.target.checked })}
                  className="w-5 h-5 text-blue-600 rounded"
                />
              </div>
            </div>

            <div className="flex gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEditTask}
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl text-xs font-bold shadow-lg shadow-blue-600/30"
              >
                Save Changes
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL 3: DUPLICATE TASK */}
      {showDuplicateModal && selectedTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl border border-slate-100"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-lg text-slate-900">Duplicate Task</h3>
                <p className="text-xs text-slate-400">Clone this task as an independent new master record</p>
              </div>
              <button onClick={() => setShowDuplicateModal(false)} className="p-2 hover:bg-slate-100 rounded-full text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">New Task Name</label>
                <input
                  type="text"
                  value={taskForm.name}
                  onChange={(e) => setTaskForm({ ...taskForm, name: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-900 border-none"
                />
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Area / Location</label>
                <select
                  value={taskForm.area}
                  onChange={(e) => setTaskForm({ ...taskForm, area: e.target.value })}
                  className="w-full px-3 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-800 border-none"
                >
                  {areaList.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Frequency</label>
                <select
                  value={taskForm.frequency}
                  onChange={(e) => setTaskForm({ ...taskForm, frequency: e.target.value as ExactFrequency })}
                  className="w-full px-4 py-3 bg-slate-50 rounded-2xl text-xs font-bold text-slate-900 border-none"
                >
                  {Object.entries(FREQUENCY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowDuplicateModal(false)}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveDuplicateTask}
                className="flex-1 py-3 bg-purple-600 hover:bg-purple-700 text-white rounded-2xl text-xs font-bold shadow-lg shadow-purple-600/30"
              >
                Create Cloned Task
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL 4: DELETE SAFETY CHECK */}
      {showDeleteModal && selectedTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl border border-slate-100"
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>

            <div className="text-center space-y-2">
              <h3 className="font-extrabold text-lg text-slate-900">Task Deletion & Data Safety</h3>
              <p className="text-xs text-slate-600">
                Checking history for <strong className="text-slate-900">{selectedTemplate.name}</strong>
              </p>
            </div>

            {deleteHistoryCount === null ? (
              <div className="py-6 text-center text-xs text-slate-400 font-bold">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                Auditing historical completion records...
              </div>
            ) : deleteHistoryCount > 0 ? (
              <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 space-y-2 text-xs text-amber-900">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  Cannot permanently delete (History Protected)
                </p>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  This task contains <strong>{deleteHistoryCount}</strong> verified completion record(s) required for audit trails and weekly/monthly client reports.
                </p>
                <p className="text-[11px] font-bold text-amber-900">
                  Please use <strong>"Archive Task"</strong> instead to hide it from active schedules while preserving compliance data.
                </p>
              </div>
            ) : (
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-700">
                <p className="font-bold text-slate-900">Zero completion history found.</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  This unused task template and any pending occurrences can be safely and permanently removed.
                </p>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold"
              >
                Cancel
              </button>

              {deleteHistoryCount !== null && deleteHistoryCount > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    handleArchiveTask(selectedTemplate);
                    setShowDeleteModal(false);
                  }}
                  className="flex-1 py-3 bg-amber-600 hover:bg-amber-700 text-white rounded-2xl text-xs font-bold"
                >
                  Archive Task Instead
                </button>
              ) : (
                <button
                  type="button"
                  disabled={deleteHistoryCount === null}
                  onClick={handleConfirmDelete}
                  className="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-xs font-bold disabled:opacity-50"
                >
                  Delete Permanently
                </button>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL 5: TASK COMPLETION HISTORY LOGS */}
      {showHistoryModal && selectedTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-5 shadow-2xl border border-slate-100 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-extrabold text-lg text-slate-900">Task Completion History</h3>
                <p className="text-xs text-slate-500 font-bold">{selectedTemplate.name} ({selectedTemplate.area})</p>
              </div>
              <button onClick={() => setShowHistoryModal(false)} className="p-2 hover:bg-slate-100 rounded-full text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="max-h-[60vh] overflow-y-auto space-y-3 pr-1">
              {historyLoading ? (
                <div className="py-12 text-center text-xs text-slate-400 font-bold">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                  Loading historical completion logs...
                </div>
              ) : templateHistory.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs font-bold">
                  No completion records logged yet for this task.
                </div>
              ) : (
                templateHistory.map((occ) => (
                  <div key={occ.id} className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md font-bold text-[10px]">
                        COMPLETED
                      </span>
                      <span className="font-mono text-slate-500 text-[11px]">
                        {occ.completedDate} {occ.completedTime || ''}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-slate-700">
                      <span>Completed By: <strong className="text-slate-900">{occ.completedBy || 'MKS Cleaning Team'}</strong></span>
                      <span className="text-slate-400">Due Date: {occ.dueDate}</span>
                    </div>

                    {occ.workerNote && (
                      <div className="p-2.5 bg-white rounded-xl border border-slate-200 text-slate-700 text-[11px]">
                        <strong className="text-slate-900 block mb-0.5">Worker Note:</strong>
                        {occ.workerNote}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 text-right">
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="px-5 py-2.5 bg-slate-900 text-white rounded-xl text-xs font-bold"
              >
                Close History
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
