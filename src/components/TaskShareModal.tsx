import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Share2, 
  Copy, 
  Send, 
  FileText, 
  Check, 
  X, 
  Sparkles, 
  Download, 
  ShieldCheck, 
  MessageSquare,
  Smartphone,
  ExternalLink,
  Clock,
  User,
  Users
} from 'lucide-react';
import { format } from 'date-fns';
import { TaskOccurrence } from '../types/taskMaster';
import { 
  formatTaskAssignmentShareMessage, 
  recordTaskShareHistory, 
  exportTaskAssignmentPDF 
} from '../services/taskMasterService';

interface TaskShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedTasks: TaskOccurrence[];
  currentSupervisor: string;
}

export default function TaskShareModal({
  isOpen,
  onClose,
  selectedTasks,
  currentSupervisor
}: TaskShareModalProps) {
  if (!isOpen || selectedTasks.length === 0) return null;

  const firstTask = selectedTasks[0];
  const [assignedWorker, setAssignedWorker] = useState<string>(firstTask?.assignedTo || 'MD RASHED');
  const [assignedTeam, setAssignedTeam] = useState<string>(firstTask?.assignedTeam || 'MKS General Operations');
  const [customDueDate, setCustomDueDate] = useState<string>(firstTask?.dueDate || format(new Date(), 'yyyy-MM-dd'));
  const [customDueTime, setCustomDueTime] = useState<string>(firstTask?.dueTime || '17:00');
  const [supervisorNote, setSupervisorNote] = useState<string>(
    firstTask?.supervisorNote || 'Complete before 5:00 PM.'
  );

  const [copied, setCopied] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  // Generate the formatted text
  const shareMessage = useMemo(() => {
    return formatTaskAssignmentShareMessage({
      tasks: selectedTasks,
      assignedTo: assignedWorker,
      assignedTeam: assignedTeam !== 'MKS General Operations' ? assignedTeam : undefined,
      supervisorName: currentSupervisor || 'MD JOY HOSSEN',
      supervisorNote,
      customDueDate,
      customDueTime
    });
  }, [selectedTasks, assignedWorker, assignedTeam, currentSupervisor, supervisorNote, customDueDate, customDueTime]);

  // Record history helper
  const logShare = async (method: 'whatsapp' | 'native_share' | 'copy' | 'pdf') => {
    await recordTaskShareHistory({
      sharedBy: currentSupervisor || 'MD JOY HOSSEN',
      sharedTo: assignedWorker,
      targetType: assignedTeam && assignedTeam !== 'MKS General Operations' ? 'team' : 'worker',
      tasks: selectedTasks,
      shareMethod: method,
      supervisorNote
    });
  };

  // 1. Copy to Clipboard
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareMessage);
      setCopied(true);
      setShareFeedback('Task summary copied to clipboard!');
      await logShare('copy');
      setTimeout(() => {
        setCopied(false);
        setShareFeedback(null);
      }, 3000);
    } catch (err) {
      alert('Could not copy to clipboard.');
    }
  };

  // 2. Native Mobile Share (Web Share API)
  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Task Assignment — ${assignedWorker}`,
          text: shareMessage
        });
        setShareFeedback('Shared successfully!');
        await logShare('native_share');
        setTimeout(() => setShareFeedback(null), 3000);
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          handleCopy();
        }
      }
    } else {
      handleCopy();
    }
  };

  // 3. WhatsApp Direct
  const handleWhatsApp = async () => {
    const encodedText = encodeURIComponent(shareMessage);
    const whatsappUrl = `https://wa.me/?text=${encodedText}`;
    window.open(whatsappUrl, '_blank');
    await logShare('whatsapp');
    setShareFeedback('Opened WhatsApp!');
    setTimeout(() => setShareFeedback(null), 3000);
  };

  // 4. PDF Download
  const handlePDF = async () => {
    exportTaskAssignmentPDF({
      tasks: selectedTasks,
      assignedTo: assignedWorker,
      assignedTeam,
      supervisorName: currentSupervisor || 'MD JOY HOSSEN',
      supervisorNote,
      dueDate: customDueDate,
      dueTime: customDueTime
    });
    await logShare('pdf');
    setShareFeedback('Generated PDF Assignment Sheet!');
    setTimeout(() => setShareFeedback(null), 3000);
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
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 flex items-center justify-center font-bold shadow-md">
              <Share2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-white leading-tight">
                ONE-CLICK SHARE TASKS
              </h3>
              <p className="text-xs text-slate-400 font-medium">
                Share {selectedTasks.length} assigned {selectedTasks.length === 1 ? 'task' : 'tasks'} with your team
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

        {/* Feedback Alert */}
        <AnimatePresence>
          {shareFeedback && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="bg-emerald-600 text-white px-4 py-2.5 text-xs font-bold flex items-center gap-2"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              {shareFeedback}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Quick Edit of Recipient & Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
            <div>
              <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">
                Recipient / Worker
              </label>
              <input
                type="text"
                value={assignedWorker}
                onChange={(e) => setAssignedWorker(e.target.value)}
                className="w-full p-2 text-xs font-bold border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">
                Due Time
              </label>
              <input
                type="text"
                value={customDueTime}
                onChange={(e) => setCustomDueTime(e.target.value)}
                placeholder="e.g. 17:00"
                className="w-full p-2 text-xs font-bold border border-slate-300 rounded-lg bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-black uppercase text-slate-500 mb-1">
                Supervisor Note (Included in message)
              </label>
              <input
                type="text"
                value={supervisorNote}
                onChange={(e) => setSupervisorNote(e.target.value)}
                className="w-full p-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          {/* Formatted Message Preview */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                Message Preview (Optimized for WhatsApp / SMS)
              </span>
              <span className="text-[10px] text-slate-400 font-semibold">
                {selectedTasks.length} Tasks Included
              </span>
            </div>
            <div className="bg-slate-900 text-emerald-300 font-mono text-xs p-3.5 rounded-2xl border border-slate-800 max-h-56 overflow-y-auto whitespace-pre-wrap leading-relaxed shadow-inner">
              {shareMessage}
            </div>
          </div>

          {/* 4 Quick Action Buttons (Large, Mobile-First) */}
          <div className="pt-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-2 text-center">
              Choose Sharing Channel
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {/* WhatsApp */}
              <button
                onClick={handleWhatsApp}
                className="py-3 px-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold text-xs rounded-xl shadow-md transition-all flex flex-col items-center justify-center gap-1.5"
              >
                <MessageSquare className="w-5 h-5 fill-current" />
                <span>WHATSAPP</span>
              </button>

              {/* Native Mobile Share */}
              <button
                onClick={handleNativeShare}
                className="py-3 px-2 bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-xs rounded-xl shadow-md transition-all flex flex-col items-center justify-center gap-1.5"
              >
                <Share2 className="w-5 h-5" />
                <span>SHARE</span>
              </button>

              {/* Copy Text */}
              <button
                onClick={handleCopy}
                className="py-3 px-2 bg-slate-800 hover:bg-slate-900 active:bg-black text-white font-bold text-xs rounded-xl shadow-md transition-all flex flex-col items-center justify-center gap-1.5"
              >
                {copied ? (
                  <>
                    <Check className="w-5 h-5 text-emerald-400 stroke-[3]" />
                    <span className="text-emerald-300">COPIED</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-5 h-5" />
                    <span>COPY</span>
                  </>
                )}
              </button>

              {/* PDF Export */}
              <button
                onClick={handlePDF}
                className="py-3 px-2 bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-bold text-xs rounded-xl shadow-md transition-all flex flex-col items-center justify-center gap-1.5"
              >
                <FileText className="w-5 h-5" />
                <span>PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="bg-slate-50 px-5 py-3 border-t border-slate-100 flex items-center justify-between">
          <span className="text-[11px] text-slate-500 font-medium">
            Supervisor: <b className="text-slate-800">{currentSupervisor || 'MD JOY HOSSEN'}</b>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
}
