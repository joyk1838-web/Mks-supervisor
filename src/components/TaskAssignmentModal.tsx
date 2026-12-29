import React, { useState } from 'react';
import { motion } from 'motion/react';
import { 
  Users, 
  User, 
  Calendar, 
  Clock, 
  AlertCircle, 
  Check, 
  X, 
  ShieldCheck, 
  Layers, 
  Sparkles,
  FileText,
  CheckSquare
} from 'lucide-react';
import { format } from 'date-fns';
import { TaskOccurrence, TaskPriority } from '../types/taskMaster';
import { bulkAssignTaskOccurrences, BulkAssignParams } from '../services/taskMasterService';

interface TaskAssignmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTasks: TaskOccurrence[];
  staffList: { id: string; name: string; role?: string }[];
  currentSupervisor: string;
  onAssignedSuccessfully: (updatedCount: number) => void;
}

const DEFAULT_TEAMS = [
  'MKS General Operations',
  'Washroom & Hygiene Team',
  'Floor Care & Scrubbing Crew',
  'Glass & High Dusting Team',
  'Production & Cleanroom Team',
  'Office & Common Area Team',
  'Waste & External Area Team'
];

export default function TaskAssignmentModal({
  isOpen,
  onClose,
  selectedTasks,
  staffList,
  currentSupervisor,
  onAssignedSuccessfully
}: TaskAssignmentModalProps) {
  if (!isOpen || selectedTasks.length === 0) return null;

  const defaultWorker = selectedTasks[0]?.assignedTo || staffList[0]?.name || 'MD RASHED';
  const defaultTeam = selectedTasks[0]?.assignedTeam || 'MKS General Operations';

  const [assignmentMode, setAssignmentMode] = useState<'worker' | 'team' | 'multiple'>('worker');
  const [selectedWorker, setSelectedWorker] = useState<string>(defaultWorker);
  const [selectedTeam, setSelectedTeam] = useState<string>(defaultTeam);
  const [selectedWorkersList, setSelectedWorkersList] = useState<string[]>([defaultWorker]);

  const [dueDate, setDueDate] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [dueTime, setDueTime] = useState<string>('17:00');
  const [priority, setPriority] = useState<TaskPriority>(selectedTasks[0]?.priority || 'medium');
  const [supervisorNote, setSupervisorNote] = useState<string>('Complete before 5:00 PM.');
  const [instructions, setInstructions] = useState<string>('Follow standard SOW cleaning procedure.');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Toggle worker in multiple selection
  const handleToggleWorker = (workerName: string) => {
    setSelectedWorkersList(prev => 
      prev.includes(workerName) 
        ? prev.filter(w => w !== workerName) 
        : [...prev, workerName]
    );
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      let finalAssignedTo = selectedWorker;
      let finalAssignedWorkers = [selectedWorker];

      if (assignmentMode === 'team') {
        finalAssignedTo = selectedTeam;
        finalAssignedWorkers = selectedWorkersList.length > 0 ? selectedWorkersList : [selectedTeam];
      } else if (assignmentMode === 'multiple') {
        finalAssignedTo = selectedWorkersList.join(', ') || selectedWorker;
        finalAssignedWorkers = selectedWorkersList;
      }

      const params: BulkAssignParams = {
        taskIds: selectedTasks.map(t => t.id),
        assignedTo: finalAssignedTo,
        assignedTeam: selectedTeam,
        assignedWorkers: finalAssignedWorkers,
        dueDate,
        dueTime,
        priority,
        supervisorNote,
        instructions,
        assignedBy: currentSupervisor || 'MD JOY HOSSEN'
      };

      const result = await bulkAssignTaskOccurrences(params);
      onAssignedSuccessfully(result.updated);
      onClose();
    } catch (err: any) {
      alert(`Assignment failed: ${err.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-6"
      >
        {/* Header */}
        <div className="bg-slate-900 text-white p-4 sm:p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-600 flex items-center justify-center font-bold shadow-md">
              <Users className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-white leading-tight">
                ASSIGN {selectedTasks.length} {selectedTasks.length === 1 ? 'TASK' : 'TASKS'}
              </h3>
              <p className="text-xs text-slate-400 font-medium">
                Assign to specific worker, team, or multiple cleaners
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center font-bold text-sm transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selected Tasks Preview Pills */}
        <div className="bg-slate-50 border-b border-slate-200 p-3 max-h-28 overflow-y-auto">
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-1">
            Selected Tasks ({selectedTasks.length}):
          </span>
          <div className="flex flex-wrap gap-1.5">
            {selectedTasks.map(t => (
              <span 
                key={t.id}
                className="text-[11px] font-semibold bg-white text-slate-700 px-2.5 py-1 rounded-lg border border-slate-200 shadow-xs flex items-center gap-1"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                <b className="text-slate-900">{t.area}:</b> {t.name}
              </span>
            ))}
          </div>
        </div>

        <form onSubmit={handleAssign} className="p-4 sm:p-5 space-y-4 text-xs">
          {/* Assignment Target Switcher: Worker | Team | Multiple */}
          <div>
            <label className="block text-xs font-black uppercase tracking-wider text-slate-700 mb-1.5">
              Assign Type
            </label>
            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setAssignmentMode('worker')}
                className={`py-2 rounded-lg font-bold transition-all text-center ${
                  assignmentMode === 'worker'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Single Worker
              </button>
              <button
                type="button"
                onClick={() => setAssignmentMode('team')}
                className={`py-2 rounded-lg font-bold transition-all text-center ${
                  assignmentMode === 'team'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Assign Team
              </button>
              <button
                type="button"
                onClick={() => setAssignmentMode('multiple')}
                className={`py-2 rounded-lg font-bold transition-all text-center ${
                  assignmentMode === 'multiple'
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Multiple Workers
              </button>
            </div>
          </div>

          {/* 1. Single Worker Mode */}
          {assignmentMode === 'worker' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Assign to Worker
              </label>
              <select
                value={selectedWorker}
                onChange={(e) => setSelectedWorker(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-xl bg-white font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                {staffList.map(s => (
                  <option key={s.id} value={s.name}>
                    {s.name} {s.role ? `(${s.role})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 2. Team Mode */}
          {assignmentMode === 'team' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Select Operational Team
              </label>
              <select
                value={selectedTeam}
                onChange={(e) => setSelectedTeam(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-xl bg-white font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                {DEFAULT_TEAMS.map(team => (
                  <option key={team} value={team}>{team}</option>
                ))}
              </select>
            </div>
          )}

          {/* 3. Multiple Workers Checkboxes */}
          {assignmentMode === 'multiple' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Select Assigned Cleaners
              </label>
              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200 max-h-36 overflow-y-auto">
                {staffList.map(s => (
                  <label
                    key={s.id}
                    className={`flex items-center gap-2 p-2 rounded-lg border text-xs font-semibold cursor-pointer transition-all ${
                      selectedWorkersList.includes(s.name)
                        ? 'bg-blue-50 border-blue-300 text-blue-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedWorkersList.includes(s.name)}
                      onChange={() => handleToggleWorker(s.name)}
                      className="rounded text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
                    />
                    <span className="truncate">{s.name}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Due Date, Due Time & Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Due Time / Window
              </label>
              <input
                type="text"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                placeholder="e.g. 17:00 or Before 5 PM"
                className="w-full p-2.5 border border-slate-300 rounded-xl font-semibold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full p-2.5 border border-slate-300 rounded-xl font-bold text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="low">Low (Routine)</option>
                <option value="medium">Normal / Standard</option>
                <option value="high">High Priority</option>
                <option value="urgent">Urgent / Immediate</option>
              </select>
            </div>
          </div>

          {/* Supervisor Note */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Supervisor Note
            </label>
            <input
              type="text"
              value={supervisorNote}
              onChange={(e) => setSupervisorNote(e.target.value)}
              placeholder="e.g. Complete before 5:00 PM."
              className="w-full p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          {/* Task Instructions */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Task Instructions
            </label>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Special instructions, precautions, or chemicals to use..."
              className="w-full p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:ring-2 focus:ring-blue-500 focus:outline-none"
            />
          </div>

          {/* Footer Actions */}
          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="py-3 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="py-3 px-4 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold rounded-xl shadow-md transition-all flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <span>Assigning...</span>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  ASSIGN {selectedTasks.length} {selectedTasks.length === 1 ? 'TASK' : 'TASKS'}
                </>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
