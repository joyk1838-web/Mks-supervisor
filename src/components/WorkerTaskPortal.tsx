import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  CheckSquare, 
  Clock, 
  MapPin, 
  AlertCircle, 
  CheckCircle2, 
  Play, 
  MessageSquare, 
  RefreshCw, 
  User, 
  Sparkles, 
  Calendar, 
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  ChevronRight,
  Check
} from 'lucide-react';
import { format, isToday, isPast, parseISO, isFuture } from 'date-fns';
import { 
  TaskOccurrence, 
  OccurrenceStatus, 
  STATUS_BADGES, 
  STATUS_LABELS, 
  PRIORITY_BADGES 
} from '../types/taskMaster';
import { 
  startTaskOccurrence, 
  completeTaskOccurrence, 
  addWorkerNoteToOccurrence 
} from '../services/taskMasterService';
import { subscribeToCollection } from '../services/db';
import { BRAND } from '../constants/brand';

const WORKER_NAMES = [
  'MD JOY HOSSEN',
  'MD RASHED',
  'FATIK CHANDRA DAS',
  'MD SHAHEEN HOSSAIN',
  'ISMAIL HOSEN',
  'MD SHAKIL AHMED',
  'NUR ISLAM',
  'SOHAG HOSSAIN',
  'MKS Cleaning Team'
];

const QUICK_NOTES = [
  'Cleaning completed per SOW standard.',
  'Minor stain remains, chemical applied.',
  'Area occupied, completed after clearance.',
  'Floor scrubbed and buffed.',
  'Trash emptied and new liner installed.',
  'High dusting completed.'
];

interface WorkerTaskPortalProps {
  initialWorkerName?: string;
  onSwitchToSupervisor?: () => void;
}

export default function WorkerTaskPortal({ initialWorkerName, onSwitchToSupervisor }: WorkerTaskPortalProps) {
  // Read worker query param if available
  const urlParams = new URLSearchParams(window.location.search);
  const paramWorker = urlParams.get('worker') || initialWorkerName || 'MD RASHED';

  const [selectedWorker, setSelectedWorker] = useState<string>(paramWorker);
  const [occurrences, setOccurrences] = useState<TaskOccurrence[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'today' | 'upcoming' | 'overdue' | 'completed'>('today');

  // Completion modal state
  const [activeTask, setActiveTask] = useState<TaskOccurrence | null>(null);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [workerNote, setWorkerNote] = useState('Cleaning completed per SOW standard.');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Subscribe in real-time to all occurrences
  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeToCollection('taskOccurrences', (data) => {
      setOccurrences(data as TaskOccurrence[]);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Filter tasks assigned to selected worker or their team
  const workerTasks = useMemo(() => {
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const nameLower = selectedWorker.toLowerCase();

    return occurrences.filter(occ => {
      if (occ.status === 'archived' || occ.status === 'inactive') return false;

      const assignedToLower = (occ.assignedTo || '').toLowerCase();
      const assignedTeamLower = (occ.assignedTeam || '').toLowerCase();
      const workerList = (occ.assignedWorkers || []).map(w => w.toLowerCase());

      const isAssigned = 
        assignedToLower.includes(nameLower) ||
        workerList.includes(nameLower) ||
        assignedToLower === 'mks cleaning team' ||
        selectedWorker === 'ALL' ||
        (nameLower.includes('rashed') && assignedToLower.includes('rashed')) ||
        (nameLower.includes('joy') && (assignedToLower.includes('joy') || assignedToLower.includes('supervisor')));

      return isAssigned;
    });
  }, [occurrences, selectedWorker]);

  // Categorize into Today, Upcoming, Overdue, Completed
  const { todayTasks, upcomingTasks, overdueTasks, completedTodayTasks } = useMemo(() => {
    const todayStr = format(new Date(), 'yyyy-MM-dd');

    const today: TaskOccurrence[] = [];
    const upcoming: TaskOccurrence[] = [];
    const overdue: TaskOccurrence[] = [];
    const completedToday: TaskOccurrence[] = [];

    workerTasks.forEach(t => {
      const isDone = t.status === 'completed' || t.status === 'verified';
      
      if (isDone) {
        if (t.completedDate === todayStr || t.dueDate === todayStr) {
          completedToday.push(t);
        }
      } else {
        if (t.status === 'overdue' || (t.dueDate < todayStr)) {
          overdue.push(t);
        } else if (t.dueDate === todayStr) {
          today.push(t);
        } else if (t.dueDate > todayStr) {
          upcoming.push(t);
        }
      }
    });

    return {
      todayTasks: today,
      upcomingTasks: upcoming,
      overdueTasks: overdue,
      completedTodayTasks: completedToday
    };
  }, [workerTasks]);

  // Handle Start Task
  const handleStart = async (task: TaskOccurrence) => {
    try {
      await startTaskOccurrence(task.id, selectedWorker);
      setActionSuccess(`Started task: "${task.name}"`);
      setTimeout(() => setActionSuccess(null), 3000);
    } catch (err: any) {
      alert(`Could not start task: ${err.message}`);
    }
  };

  // Open Complete Modal
  const handleOpenComplete = (task: TaskOccurrence) => {
    setActiveTask(task);
    setWorkerNote('Cleaning completed per SOW standard.');
    setShowCompleteModal(true);
  };

  // Confirm Complete Task
  const handleConfirmComplete = async () => {
    if (!activeTask) return;
    setIsSubmitting(true);
    try {
      await completeTaskOccurrence(activeTask, workerNote, selectedWorker);
      setShowCompleteModal(false);
      setActiveTask(null);
      setActionSuccess(`Completed: "${activeTask.name}"! Status updated for Supervisor.`);
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (err: any) {
      alert(`Could not complete task: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Active list according to selected tab
  const displayTasks = useMemo(() => {
    switch (activeTab) {
      case 'today': return todayTasks;
      case 'upcoming': return upcomingTasks;
      case 'overdue': return overdueTasks;
      case 'completed': return completedTodayTasks;
      default: return todayTasks;
    }
  }, [activeTab, todayTasks, upcomingTasks, overdueTasks, completedTodayTasks]);

  const totalActive = todayTasks.length + overdueTasks.length;
  const totalCompleted = completedTodayTasks.length;
  const progressPercent = (totalActive + totalCompleted) > 0 
    ? Math.round((totalCompleted / (totalActive + totalCompleted)) * 100) 
    : 100;

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-20 font-sans">
      {/* 1. Mobile Header & Worker Picker */}
      <header className="bg-slate-900 text-white pt-4 pb-6 px-4 shadow-lg sticky top-0 z-30">
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-md">
                <CheckSquare className="w-5 h-5 text-slate-950 font-bold" />
              </div>
              <div>
                <h1 className="text-base font-black tracking-tight leading-none text-white">
                  MY TASK PORTAL
                </h1>
                <p className="text-[11px] text-slate-400 font-medium tracking-wide uppercase mt-0.5">
                  NETTOYAGE STATION • MKS
                </p>
              </div>
            </div>

            {onSwitchToSupervisor && (
              <button
                onClick={onSwitchToSupervisor}
                className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg border border-slate-700 transition-colors flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-blue-400" />
                Supervisor
              </button>
            )}
          </div>

          {/* Worker Selector Dropdown */}
          <div className="bg-slate-800/90 border border-slate-700/80 rounded-xl p-2 flex items-center justify-between gap-3 shadow-inner">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-600/30 text-blue-400 flex items-center justify-center shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider leading-none mb-1">
                  Assigned Worker
                </span>
                <select
                  value={selectedWorker}
                  onChange={(e) => setSelectedWorker(e.target.value)}
                  className="bg-transparent text-sm font-bold text-white w-full focus:outline-none focus:ring-0 cursor-pointer"
                >
                  {WORKER_NAMES.map(name => (
                    <option key={name} value={name} className="bg-slate-900 text-white">
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="text-right shrink-0 pr-1">
              <span className="text-[10px] text-slate-400 block font-medium">Today</span>
              <span className="text-xs font-bold text-emerald-400">
                {format(new Date(), 'dd MMM yyyy')}
              </span>
            </div>
          </div>

          {/* Daily Progress Gauge */}
          <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex items-center justify-between text-xs">
            <span className="text-slate-400 font-medium">
              Today's Progress: <b className="text-white">{totalCompleted}</b> / {totalActive + totalCompleted} Done
            </span>
            <span className="font-bold text-emerald-400">{progressPercent}%</span>
          </div>
          <div className="w-full bg-slate-800 rounded-full h-2 mt-1.5 overflow-hidden">
            <div 
              className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full transition-all duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </header>

      {/* Action Toast Alert */}
      <AnimatePresence>
        {actionSuccess && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-20 left-4 right-4 z-50 max-w-md mx-auto bg-emerald-600 text-white p-3.5 rounded-xl shadow-2xl flex items-center gap-3 border border-emerald-400"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0 text-white" />
            <span className="text-xs font-bold flex-1">{actionSuccess}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Main Content Container */}
      <main className="max-w-2xl mx-auto px-3.5 pt-4">
        {/* Navigation Tabs (Today, Upcoming, Overdue, Completed) */}
        <div className="grid grid-cols-4 gap-1.5 p-1 bg-white rounded-2xl shadow-sm border border-slate-200/80 mb-4">
          <button
            onClick={() => setActiveTab('today')}
            className={`py-2 px-1 rounded-xl text-center font-bold text-xs transition-all relative ${
              activeTab === 'today'
                ? 'bg-blue-600 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <div>Today</div>
            <div className={`text-[10px] font-black mt-0.5 ${activeTab === 'today' ? 'text-blue-100' : 'text-blue-600'}`}>
              {todayTasks.length}
            </div>
          </button>

          <button
            onClick={() => setActiveTab('overdue')}
            className={`py-2 px-1 rounded-xl text-center font-bold text-xs transition-all relative ${
              activeTab === 'overdue'
                ? 'bg-rose-600 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <div>Overdue</div>
            <div className={`text-[10px] font-black mt-0.5 ${activeTab === 'overdue' ? 'text-rose-100' : 'text-rose-600'}`}>
              {overdueTasks.length}
            </div>
          </button>

          <button
            onClick={() => setActiveTab('upcoming')}
            className={`py-2 px-1 rounded-xl text-center font-bold text-xs transition-all ${
              activeTab === 'upcoming'
                ? 'bg-slate-800 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <div>Upcoming</div>
            <div className={`text-[10px] font-black mt-0.5 ${activeTab === 'upcoming' ? 'text-slate-200' : 'text-slate-500'}`}>
              {upcomingTasks.length}
            </div>
          </button>

          <button
            onClick={() => setActiveTab('completed')}
            className={`py-2 px-1 rounded-xl text-center font-bold text-xs transition-all ${
              activeTab === 'completed'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <div>Completed</div>
            <div className={`text-[10px] font-black mt-0.5 ${activeTab === 'completed' ? 'text-emerald-100' : 'text-emerald-600'}`}>
              {completedTodayTasks.length}
            </div>
          </button>
        </div>

        {/* Task Cards List */}
        {loading ? (
          <div className="py-16 text-center text-slate-400">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-blue-600 mb-2" />
            <p className="text-xs font-semibold">Loading assigned tasks...</p>
          </div>
        ) : displayTasks.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 text-center border border-slate-200/80 shadow-sm mt-2">
            <div className="w-14 h-14 rounded-2xl bg-slate-50 text-slate-400 mx-auto flex items-center justify-center mb-3">
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
            </div>
            <h3 className="text-base font-bold text-slate-800">
              {activeTab === 'completed'
                ? 'No Completed Tasks Yet Today'
                : activeTab === 'overdue'
                ? 'No Overdue Tasks!'
                : 'All Caught Up!'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-xs mx-auto">
              {activeTab === 'overdue'
                ? 'Great job keeping up with your cleaning schedule.'
                : `No tasks found in "${activeTab.toUpperCase()}" for ${selectedWorker}.`}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayTasks.map((task) => {
              const badge = STATUS_BADGES[task.status] || STATUS_BADGES.pending;
              const isOverdue = task.status === 'overdue' || (task.dueDate < format(new Date(), 'yyyy-MM-dd') && task.status !== 'completed');
              const isFinished = task.status === 'completed' || task.status === 'verified';
              const inProgress = task.status === 'in_progress';

              return (
                <motion.div
                  key={task.id}
                  layout
                  className={`bg-white rounded-2xl p-4 border transition-all shadow-sm ${
                    isOverdue
                      ? 'border-rose-300 bg-rose-50/20'
                      : isFinished
                      ? 'border-emerald-200 bg-emerald-50/10'
                      : inProgress
                      ? 'border-amber-300 ring-2 ring-amber-400/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {/* Card Header: Area & Status */}
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
                      <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate">{task.area}</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {task.priority && task.priority !== 'medium' && (
                        <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                          task.priority === 'urgent'
                            ? 'bg-rose-100 text-rose-700 border border-rose-200'
                            : task.priority === 'high'
                            ? 'bg-orange-100 text-orange-700 border border-orange-200'
                            : 'bg-slate-100 text-slate-600'
                        }`}>
                          {task.priority}
                        </span>
                      )}

                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${badge.bg} ${badge.text} border ${badge.border}`}>
                        {STATUS_LABELS[task.status] || task.status}
                      </span>
                    </div>
                  </div>

                  {/* Task Name */}
                  <h3 className="text-sm font-black text-slate-900 leading-snug mb-2">
                    {task.name}
                  </h3>

                  {/* Due Time & Date */}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 mb-3 bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <div className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-semibold">{task.dueDate}</span>
                    </div>
                    {task.dueTime && (
                      <div className="flex items-center gap-1 text-blue-700 font-bold">
                        <Clock className="w-3.5 h-3.5 text-blue-500" />
                        <span>Due: {task.dueTime}</span>
                      </div>
                    )}
                    {task.dueSlot && !task.dueTime && (
                      <span className="text-[11px] text-slate-500">({task.dueSlot})</span>
                    )}
                  </div>

                  {/* Instructions & Supervisor Note if any */}
                  {(task.instructions || task.supervisorNote) && (
                    <div className="mb-3 space-y-1.5">
                      {task.instructions && (
                        <div className="text-xs bg-sky-50 text-sky-900 p-2.5 rounded-xl border border-sky-100">
                          <span className="font-bold block text-[11px] text-sky-800 mb-0.5">Instructions:</span>
                          {task.instructions}
                        </div>
                      )}
                      {task.supervisorNote && (
                        <div className="text-xs bg-amber-50 text-amber-900 p-2.5 rounded-xl border border-amber-200">
                          <span className="font-bold block text-[11px] text-amber-800 mb-0.5">Supervisor Note:</span>
                          {task.supervisorNote}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Worker Note (if already completed) */}
                  {task.workerNote && isFinished && (
                    <div className="text-xs text-emerald-800 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 mb-3">
                      <span className="font-bold block text-[11px] text-emerald-900 mb-0.5">Worker Note:</span>
                      {task.workerNote}
                    </div>
                  )}

                  {/* Action Buttons */}
                  {!isFinished ? (
                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100">
                      {task.status !== 'in_progress' ? (
                        <button
                          onClick={() => handleStart(task)}
                          className="py-2.5 px-3 bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" />
                          START TASK
                        </button>
                      ) : (
                        <div className="py-2.5 px-3 bg-amber-50 text-amber-800 font-bold text-xs rounded-xl border border-amber-200 flex items-center justify-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 animate-spin text-amber-600" />
                          IN PROGRESS
                        </div>
                      )}

                      <button
                        onClick={() => handleOpenComplete(task)}
                        className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5"
                      >
                        <Check className="w-4 h-4 stroke-[3]" />
                        COMPLETE
                      </button>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-emerald-100 flex items-center justify-between text-xs text-emerald-700 font-bold">
                      <span className="flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        Completed & Logged
                      </span>
                      <span className="text-[11px] text-slate-400 font-normal">
                        {task.completedTime || task.completedDate || 'Today'}
                      </span>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </div>
        )}
      </main>

      {/* 3. Task Completion Modal */}
      <AnimatePresence>
        {showCompleteModal && activeTask && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
            <motion.div
              initial={{ opacity: 0, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 50 }}
              className="bg-white w-full max-w-lg rounded-3xl p-5 shadow-2xl border border-slate-200"
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                    <Check className="w-5 h-5 stroke-[3]" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">COMPLETE TASK</h3>
                    <p className="text-xs text-slate-500 font-medium">{activeTask.area}</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowCompleteModal(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center font-bold text-xs"
                >
                  ✕
                </button>
              </div>

              <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200/80 mb-4">
                <h4 className="text-xs font-black text-slate-800">{activeTask.name}</h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Assigned To: <b className="text-slate-700">{selectedWorker}</b>
                </p>
              </div>

              {/* Worker Notes */}
              <div className="mb-4">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                  Worker Note (Optional)
                </label>
                <textarea
                  value={workerNote}
                  onChange={(e) => setWorkerNote(e.target.value)}
                  rows={3}
                  className="w-full text-xs p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 focus:outline-none bg-white"
                  placeholder="Enter remarks e.g. Cleaning completed, minor stain remains..."
                />

                {/* Quick Note Chips */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {QUICK_NOTES.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setWorkerNote(chip)}
                      className="text-[10px] px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 rounded-lg border border-slate-200 transition-colors font-medium text-left"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setShowCompleteModal(false)}
                  disabled={isSubmitting}
                  className="py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmComplete}
                  disabled={isSubmitting}
                  className="py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-center gap-1.5"
                >
                  {isSubmitting ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      SUBMIT COMPLETE
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
