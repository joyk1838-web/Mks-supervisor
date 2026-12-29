import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, 
  UserCheck, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  Share2, 
  ExternalLink, 
  History, 
  Filter, 
  Sparkles, 
  MessageSquare, 
  FileText, 
  Copy, 
  Calendar,
  ChevronRight,
  TrendingUp,
  ShieldCheck,
  Check
} from 'lucide-react';
import { format } from 'date-fns';
import { TaskOccurrence, TaskShareHistory } from '../types/taskMaster';
import { subscribeToCollection } from '../services/db';

interface TeamTrackingDashboardProps {
  occurrences: TaskOccurrence[];
  staffList: { id: string; name: string; role?: string }[];
  currentSupervisor: string;
  onFilterByWorker: (workerName: string) => void;
  onShareWithWorker: (workerName: string, tasks: TaskOccurrence[]) => void;
  onAssignToWorker: (workerName: string) => void;
}

export default function TeamTrackingDashboard({
  occurrences,
  staffList,
  currentSupervisor,
  onFilterByWorker,
  onShareWithWorker,
  onAssignToWorker
}: TeamTrackingDashboardProps) {
  const [shareHistory, setShareHistory] = useState<TaskShareHistory[]>([]);
  const [historyTab, setHistoryTab] = useState<'status' | 'history'>('status');
  const [selectedWorkerDetail, setSelectedWorkerDetail] = useState<string | null>(null);

  // Subscribe to share history
  useEffect(() => {
    const unsub = subscribeToCollection('taskShareHistory', (data) => {
      const sorted = (data as TaskShareHistory[]).sort((a, b) => {
        const timeA = a.timestamp?.seconds || 0;
        const timeB = b.timestamp?.seconds || 0;
        return timeB - timeA;
      });
      setShareHistory(sorted);
    });
    return () => unsub();
  }, []);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  // Compute stats per worker
  const workerStats = useMemo(() => {
    const defaultWorkers = [
      'MD RASHED',
      'FATIK CHANDRA DAS',
      'MD SHAHEEN HOSSAIN',
      'ISMAIL HOSEN',
      'MD SHAKIL AHMED',
      'NUR ISLAM',
      'SOHAG HOSSAIN',
      'MD JOY HOSSEN',
      'MKS Cleaning Team'
    ];

    const allWorkerNames = new Set<string>();
    defaultWorkers.forEach(w => allWorkerNames.add(w));
    staffList.forEach(s => allWorkerNames.add(s.name));
    occurrences.forEach(o => {
      if (o.assignedTo) allWorkerNames.add(o.assignedTo);
    });

    const statsMap: Record<string, {
      name: string;
      assigned: number;
      completed: number;
      inProgress: number;
      pending: number;
      overdue: number;
      tasks: TaskOccurrence[];
      rate: number;
    }> = {};

    allWorkerNames.forEach(name => {
      statsMap[name] = {
        name,
        assigned: 0,
        completed: 0,
        inProgress: 0,
        pending: 0,
        overdue: 0,
        tasks: [],
        rate: 0
      };
    });

    occurrences.forEach(occ => {
      if (occ.status === 'archived' || occ.status === 'inactive') return;

      const worker = occ.assignedTo || 'MKS Cleaning Team';
      if (!statsMap[worker]) {
        statsMap[worker] = {
          name: worker,
          assigned: 0,
          completed: 0,
          inProgress: 0,
          pending: 0,
          overdue: 0,
          tasks: [],
          rate: 0
        };
      }

      statsMap[worker].assigned += 1;
      statsMap[worker].tasks.push(occ);

      const isCompleted = occ.status === 'completed' || occ.status === 'verified';
      const isOverdue = occ.status === 'overdue' || (occ.dueDate < todayStr && !isCompleted);

      if (isCompleted) {
        statsMap[worker].completed += 1;
      } else if (occ.status === 'in_progress') {
        statsMap[worker].inProgress += 1;
      } else if (isOverdue) {
        statsMap[worker].overdue += 1;
      } else {
        statsMap[worker].pending += 1;
      }
    });

    return Object.values(statsMap)
      .filter(s => s.assigned > 0 || defaultWorkers.includes(s.name))
      .map(s => ({
        ...s,
        rate: s.assigned > 0 ? Math.round((s.completed / s.assigned) * 100) : 0
      }))
      .sort((a, b) => b.assigned - a.assigned);
  }, [occurrences, staffList, todayStr]);

  // Overall metrics
  const totals = useMemo(() => {
    const totalAssigned = occurrences.filter(o => o.status !== 'archived').length;
    const totalCompleted = occurrences.filter(o => o.status === 'completed' || o.status === 'verified').length;
    const totalInProgress = occurrences.filter(o => o.status === 'in_progress').length;
    const totalOverdue = occurrences.filter(o => o.status === 'overdue' || (o.dueDate < todayStr && !['completed', 'verified'].includes(o.status))).length;
    const totalPending = occurrences.filter(o => ['pending', 'not_started', 'due_today'].includes(o.status)).length;
    const rate = totalAssigned > 0 ? Math.round((totalCompleted / totalAssigned) * 100) : 0;

    return {
      totalAssigned,
      totalCompleted,
      totalInProgress,
      totalOverdue,
      totalPending,
      rate
    };
  }, [occurrences, todayStr]);

  return (
    <div className="space-y-4">
      {/* 1. Header & Switcher */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-indigo-600 flex items-center justify-center font-bold text-white shadow-md">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-slate-900 leading-tight">
              TEAM TASK TRACKING & SHARING
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              Real-time worker performance, task allocation, and share history
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
          <button
            onClick={() => setHistoryTab('status')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              historyTab === 'status'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Team Status
          </button>
          <button
            onClick={() => setHistoryTab('history')}
            className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              historyTab === 'history'
                ? 'bg-white text-indigo-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Share History ({shareHistory.length})
          </button>
        </div>
      </div>

      {/* 2. Top Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="bg-white rounded-2xl p-3.5 border border-slate-200 shadow-xs">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block">Total Assigned</span>
          <div className="text-xl font-black text-slate-900 mt-1">{totals.totalAssigned}</div>
          <span className="text-[10px] font-semibold text-slate-400">All Workers</span>
        </div>

        <div className="bg-emerald-50/60 rounded-2xl p-3.5 border border-emerald-200 shadow-xs">
          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 block">Completed</span>
          <div className="text-xl font-black text-emerald-700 mt-1">{totals.totalCompleted}</div>
          <span className="text-[10px] font-bold text-emerald-600">{totals.rate}% Done</span>
        </div>

        <div className="bg-amber-50/60 rounded-2xl p-3.5 border border-amber-200 shadow-xs">
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 block">In Progress</span>
          <div className="text-xl font-black text-amber-800 mt-1">{totals.totalInProgress}</div>
          <span className="text-[10px] font-semibold text-amber-700">Currently Active</span>
        </div>

        <div className="bg-blue-50/60 rounded-2xl p-3.5 border border-blue-200 shadow-xs">
          <span className="text-[10px] font-black uppercase tracking-wider text-blue-700 block">Pending</span>
          <div className="text-xl font-black text-blue-700 mt-1">{totals.totalPending}</div>
          <span className="text-[10px] font-semibold text-blue-600">To be started</span>
        </div>

        <div className="bg-rose-50/60 rounded-2xl p-3.5 border border-rose-200 shadow-xs col-span-2 sm:col-span-1">
          <span className="text-[10px] font-black uppercase tracking-wider text-rose-700 block">Overdue</span>
          <div className="text-xl font-black text-rose-700 mt-1">{totals.totalOverdue}</div>
          <span className="text-[10px] font-bold text-rose-600">Needs Attention</span>
        </div>
      </div>

      {/* 3. Tab Content */}
      {historyTab === 'status' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {workerStats.map((worker) => (
            <motion.div
              key={worker.name}
              layout
              className="bg-white rounded-2xl p-4 border border-slate-200 hover:border-indigo-300 shadow-sm transition-all flex flex-col justify-between"
            >
              <div>
                {/* Worker Name & Role */}
                <div className="flex items-start justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-black text-xs border border-slate-200">
                      {worker.name.charAt(0)}
                    </div>
                    <div>
                      <h3 className="text-xs font-black text-slate-900 leading-tight">
                        {worker.name}
                      </h3>
                      <p className="text-[10px] text-slate-500 font-medium">
                        {worker.name.includes('JOY') ? 'Supervisor' : 'Cleaner'}
                      </p>
                    </div>
                  </div>

                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                    worker.rate >= 80 ? 'bg-emerald-100 text-emerald-800' :
                    worker.rate >= 50 ? 'bg-blue-100 text-blue-800' :
                    'bg-slate-100 text-slate-700'
                  }`}>
                    {worker.rate}% Done
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-slate-100 rounded-full h-2 mb-3 overflow-hidden">
                  <div 
                    className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full transition-all"
                    style={{ width: `${worker.rate}%` }}
                  />
                </div>

                {/* Status Breakdown Chips */}
                <div className="grid grid-cols-4 gap-1.5 text-center text-[10px] mb-3">
                  <div className="bg-slate-50 p-1.5 rounded-lg border border-slate-100">
                    <span className="text-slate-400 block text-[9px] font-bold">TOTAL</span>
                    <span className="font-black text-slate-800">{worker.assigned}</span>
                  </div>
                  <div className="bg-emerald-50 p-1.5 rounded-lg border border-emerald-100">
                    <span className="text-emerald-600 block text-[9px] font-bold">DONE</span>
                    <span className="font-black text-emerald-700">{worker.completed}</span>
                  </div>
                  <div className="bg-blue-50 p-1.5 rounded-lg border border-blue-100">
                    <span className="text-blue-600 block text-[9px] font-bold">PENDING</span>
                    <span className="font-black text-blue-700">{worker.pending}</span>
                  </div>
                  <div className="bg-rose-50 p-1.5 rounded-lg border border-rose-100">
                    <span className="text-rose-600 block text-[9px] font-bold">OVERDUE</span>
                    <span className="font-black text-rose-700">{worker.overdue}</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => onFilterByWorker(worker.name)}
                  className="py-2 px-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-1"
                >
                  <Filter className="w-3 h-3" />
                  View Tasks
                </button>
                <button
                  onClick={() => onShareWithWorker(worker.name, worker.tasks)}
                  disabled={worker.tasks.length === 0}
                  className="py-2 px-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center justify-center gap-1"
                >
                  <Share2 className="w-3 h-3" />
                  Share List
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        /* Share History Tab */
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
              Recent Task Share Broadcasts
            </h3>
            <span className="text-xs text-slate-400 font-semibold">
              Total Shares: {shareHistory.length}
            </span>
          </div>

          {shareHistory.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <History className="w-8 h-8 mx-auto mb-2 text-slate-300" />
              <p className="text-xs font-bold">No task shares recorded yet.</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Use the "Share Tasks" button to send assignments via WhatsApp, PDF, or Mobile Share.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[500px] overflow-y-auto">
              {shareHistory.map((h) => (
                <div
                  key={h.id}
                  className="bg-slate-50 rounded-xl p-3 border border-slate-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 hover:bg-slate-100/80 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs ${
                      h.shareMethod === 'whatsapp' ? 'bg-emerald-100 text-emerald-700' :
                      h.shareMethod === 'pdf' ? 'bg-rose-100 text-rose-700' :
                      'bg-blue-100 text-blue-700'
                    }`}>
                      {h.shareMethod === 'whatsapp' ? <MessageSquare className="w-4 h-4 fill-current" /> :
                       h.shareMethod === 'pdf' ? <FileText className="w-4 h-4" /> :
                       <Share2 className="w-4 h-4" />}
                    </div>
                    <div>
                      <div className="text-xs font-black text-slate-900">
                        {h.sharedBy} → <span className="text-indigo-600 font-black">{h.sharedTo}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-medium">
                        {h.taskCount} {h.taskCount === 1 ? 'Task' : 'Tasks'} • Method: <b className="uppercase">{h.shareMethod}</b>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-xs font-bold text-slate-700 block">
                      {h.shareDate}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">
                      {h.shareTime}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
