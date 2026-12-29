import React, { useState, useEffect, useRef } from 'react';
import { 
  FileText, 
  Plus, 
  Search, 
  Filter, 
  Calendar, 
  User, 
  CheckCircle, 
  AlertTriangle, 
  Trash2, 
  Edit2, 
  Download, 
  X, 
  RefreshCcw, 
  ChevronRight,
  ShieldAlert,
  Award,
  Clock,
  Sparkles,
  PenTool
} from 'lucide-react';
import SignatureCanvas from 'react-signature-canvas';
import { motion, AnimatePresence } from 'motion/react';
import { 
  WorkerNote, 
  WorkerNoteCategory, 
  WorkerNotePriority, 
  WorkerNoteStatus,
  Staff,
  SystemConfig 
} from '../types';
import { 
  subscribeToCollection, 
  addDocument, 
  updateDocument, 
  deleteDocument, 
  serverTimestamp 
} from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { generateWorkerNotePDF } from '../services/pdfService';
import { BRAND } from '../constants/brand';
import { format, isToday, isThisWeek, isThisMonth, parseISO } from 'date-fns';

const CATEGORIES: WorkerNoteCategory[] = [
  'Reminder',
  'Warning',
  'Training',
  'Performance',
  'Good Job',
  'Attendance',
  'Safety',
  'Cleaning Quality',
  'Machine Handling',
  'Others'
];

const PRIORITIES: WorkerNotePriority[] = ['Low', 'Medium', 'High'];

const DEPARTMENTS = [
  'Housekeeping & Cleaning',
  'Toilet Maintenance',
  'Canteen & Dining',
  'Office & Cleanroom',
  'Machinery & Equipment',
  'General Operations',
  'Others'
];

export default function WorkerNotesView() {
  const [notes, setNotes] = useState<WorkerNote[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');

  // Modal States
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit' | 'ack'>('create');
  const [selectedNote, setSelectedNote] = useState<WorkerNote | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Form State
  const [workerName, setWorkerName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('Housekeeping & Cleaning');
  const [noteDate, setNoteDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [noteTime, setNoteTime] = useState(format(new Date(), 'HH:mm'));
  const [category, setCategory] = useState<WorkerNoteCategory>('Reminder');
  const [priority, setPriority] = useState<WorkerNotePriority>('Low');
  const [noteContent, setNoteContent] = useState('');
  const [status, setStatus] = useState<WorkerNoteStatus>('Open');
  
  // Signature Canvas Refs
  const supSigCanvasRef = useRef<SignatureCanvas | null>(null);
  const workerSigCanvasRef = useRef<SignatureCanvas | null>(null);
  const [supSignatureData, setSupSignatureData] = useState<string>('');
  const [workerSignatureData, setWorkerSignatureData] = useState<string>('');

  useEffect(() => {
    const unsubConfig = subscribeToConfig(setConfig);
    const unsubNotes = subscribeToCollection('workerNotes', (data) => {
      const sorted = (data as WorkerNote[]).sort((a, b) => {
        const dateA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : new Date(a.date || 0).getTime();
        const dateB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : new Date(b.date || 0).getTime();
        return dateB - dateA;
      });
      setNotes(sorted);
      setLoading(false);
    });

    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaffList(data as Staff[]);
    });

    return () => {
      unsubConfig();
      unsubNotes();
      unsubStaff();
    };
  }, []);

  const resetForm = () => {
    setWorkerName('');
    setEmployeeId('');
    setDepartment('Housekeeping & Cleaning');
    setNoteDate(format(new Date(), 'yyyy-MM-dd'));
    setNoteTime(format(new Date(), 'HH:mm'));
    setCategory('Reminder');
    setPriority('Low');
    setNoteContent('');
    setStatus('Open');
    setSupSignatureData('');
    setWorkerSignatureData('');
    setSelectedNote(null);
    if (supSigCanvasRef.current) supSigCanvasRef.current.clear();
    if (workerSigCanvasRef.current) workerSigCanvasRef.current.clear();
  };

  const handleOpenCreateModal = () => {
    resetForm();
    setModalMode('create');
    setShowModal(true);
  };

  const handleOpenEditModal = (note: WorkerNote) => {
    setSelectedNote(note);
    setWorkerName(note.workerName);
    setEmployeeId(note.employeeId || '');
    setDepartment(note.department || 'Housekeeping & Cleaning');
    setNoteDate(note.date);
    setNoteTime(note.time);
    setCategory(note.category);
    setPriority(note.priority);
    setNoteContent(note.notes);
    setStatus(note.status);
    setSupSignatureData(note.supervisorSignature || '');
    setWorkerSignatureData(note.workerSignature || '');
    setModalMode('edit');
    setShowModal(true);
  };

  const handleOpenAckModal = (note: WorkerNote) => {
    setSelectedNote(note);
    setWorkerSignatureData('');
    setModalMode('ack');
    setShowModal(true);
  };

  const handleWorkerSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const selectedName = e.target.value;
    setWorkerName(selectedName);
    const foundStaff = staffList.find(s => s.name.toLowerCase() === selectedName.toLowerCase());
    if (foundStaff && foundStaff.employeeId) {
      setEmployeeId(foundStaff.employeeId);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workerName || !noteContent) {
      alert('Please fill in Worker Name and Note Details');
      return;
    }

    setSubmitting(true);
    try {
      let finalSupSig = supSignatureData;
      if (supSigCanvasRef.current && !supSigCanvasRef.current.isEmpty()) {
        finalSupSig = supSigCanvasRef.current.getTrimmedCanvas().toDataURL('image/png');
      }

      let finalWorkerSig = workerSignatureData;
      if (workerSigCanvasRef.current && !workerSigCanvasRef.current.isEmpty()) {
        finalWorkerSig = workerSigCanvasRef.current.getTrimmedCanvas().toDataURL('image/png');
      }

      if (modalMode === 'create') {
        const noteId = `WN-${new Date().getFullYear()}-${String(notes.length + 1).padStart(4, '0')}`;
        const newNoteData: Omit<WorkerNote, 'id'> = {
          noteId,
          workerName,
          employeeId,
          department,
          date: noteDate,
          time: noteTime,
          category,
          priority,
          notes: noteContent,
          photos: [],
          supervisorName: config?.supervisorName || BRAND.supervisorName,
          supervisorSignature: finalSupSig,
          status,
          workerSignature: finalWorkerSig,
          workerAckDate: finalWorkerSig ? format(new Date(), 'yyyy-MM-dd') : undefined,
        };

        await addDocument('workerNotes', newNoteData);
        alert('Worker note recorded successfully!');
      } else if (modalMode === 'edit' && selectedNote) {
        const updateData: Partial<WorkerNote> = {
          workerName,
          employeeId,
          department,
          date: noteDate,
          time: noteTime,
          category,
          priority,
          notes: noteContent,
          status,
          supervisorSignature: finalSupSig || selectedNote.supervisorSignature,
          workerSignature: finalWorkerSig || selectedNote.workerSignature,
          workerAckDate: finalWorkerSig ? format(new Date(), 'yyyy-MM-dd') : selectedNote.workerAckDate
        };

        await updateDocument('workerNotes', selectedNote.id, updateData);
        alert('Worker note updated successfully!');
      } else if (modalMode === 'ack' && selectedNote) {
        if (!finalWorkerSig) {
          alert('Worker signature is required for acknowledgment');
          setSubmitting(false);
          return;
        }

        await updateDocument('workerNotes', selectedNote.id, {
          workerSignature: finalWorkerSig,
          status: 'Worker Acknowledged',
          workerAckDate: format(new Date(), 'yyyy-MM-dd')
        });
        alert('Worker acknowledgment recorded successfully!');
      }

      setShowModal(false);
      resetForm();
    } catch (err) {
      console.error("Failed to save worker note:", err);
      alert("Error saving worker note. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDocument('workerNotes', id);
      setDeleteConfirmId(null);
      alert('Note deleted successfully');
    } catch (err) {
      console.error("Failed to delete worker note:", err);
      alert("Failed to delete note. Please try again.");
    }
  };

  // Filtered list
  const filteredNotes = notes.filter(n => {
    const matchesSearch = 
      n.workerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (n.employeeId && n.employeeId.toLowerCase().includes(searchQuery.toLowerCase())) ||
      n.notes.toLowerCase().includes(searchQuery.toLowerCase()) ||
      n.noteId.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory = selectedCategory === 'all' || n.category === selectedCategory;
    const matchesStatus = selectedStatus === 'all' || n.status === selectedStatus;

    let matchesDate = true;
    if (n.date) {
      const parsedDate = parseISO(n.date);
      if (dateFilter === 'today') matchesDate = isToday(parsedDate);
      else if (dateFilter === 'week') matchesDate = isThisWeek(parsedDate);
      else if (dateFilter === 'month') matchesDate = isThisMonth(parsedDate);
    }

    return matchesSearch && matchesCategory && matchesStatus && matchesDate;
  });

  const getCategoryBadgeColor = (cat: WorkerNoteCategory) => {
    switch (cat) {
      case 'Warning': return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'Good Job': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'Training': return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'Safety': return 'bg-amber-100 text-amber-800 border-amber-200';
      default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const getPriorityColor = (p: WorkerNotePriority) => {
    switch (p) {
      case 'High': return 'bg-rose-600 text-white';
      case 'Medium': return 'bg-amber-500 text-white';
      case 'Low': return 'bg-slate-500 text-white';
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner Header */}
      <div className="bg-brand-900 text-white p-6 md:p-8 rounded-[32px] shadow-xl relative overflow-hidden flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="relative z-10 space-y-1">
          <div className="flex items-center gap-2 text-brand-200 text-xs font-bold uppercase tracking-widest">
            <ShieldAlert className="w-4 h-4" /> Operations Management
          </div>
          <h2 className="text-2xl md:text-3xl font-black tracking-tight">Worker Notes & Incident Logs</h2>
          <p className="text-sm text-brand-200 max-w-lg">
            Record supervisor reminders, performance feedback, safety warnings, and worker acknowledgments.
          </p>
        </div>

        <button
          onClick={handleOpenCreateModal}
          className="relative z-10 bg-white text-brand-900 hover:bg-slate-100 px-6 py-4 rounded-2xl font-bold transition-all shadow-lg flex items-center gap-2 text-sm shrink-0 active:scale-95"
        >
          <Plus className="w-5 h-5" /> New Worker Note
        </button>
      </div>

      {/* Search & Filter Controls */}
      <div className="bg-white p-5 rounded-[28px] border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Bar */}
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by worker name, ID, or note details..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-900 focus:bg-white transition-all"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Timeframe Filter */}
          <div className="flex bg-slate-100 p-1 rounded-2xl overflow-x-auto text-xs font-bold">
            {(['all', 'today', 'week', 'month'] as const).map((tf) => (
              <button
                key={tf}
                onClick={() => setDateFilter(tf)}
                className={`px-3 py-2 rounded-xl transition-all capitalize whitespace-nowrap ${
                  dateFilter === tf ? 'bg-white text-brand-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {tf === 'all' ? 'All Time' : tf === 'week' ? 'This Week' : tf === 'month' ? 'This Month' : 'Today'}
              </button>
            ))}
          </div>
        </div>

        {/* Dropdown Filters */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Category</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
            >
              <option value="all">All Categories</option>
              {CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">Status</label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700"
            >
              <option value="all">All Statuses</option>
              <option value="Open">Open</option>
              <option value="Worker Acknowledged">Worker Acknowledged</option>
              <option value="Closed">Closed</option>
            </select>
          </div>

          <div className="col-span-2 flex items-end justify-end">
            <span className="text-xs font-bold text-slate-500">
              Showing {filteredNotes.length} of {notes.length} records
            </span>
          </div>
        </div>
      </div>

      {/* List of Worker Notes */}
      {loading ? (
        <div className="bg-white p-12 rounded-[32px] text-center space-y-4 shadow-sm border border-slate-100">
          <div className="w-12 h-12 border-4 border-brand-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-500">Loading worker notes database...</p>
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="bg-white p-12 rounded-[32px] text-center space-y-4 border border-dashed border-slate-200">
          <div className="w-16 h-16 bg-slate-100 text-slate-400 rounded-full flex items-center justify-center mx-auto">
            <FileText className="w-8 h-8" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-800">No Worker Notes Found</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
              There are no worker notes matching your current filter criteria or search query.
            </p>
          </div>
          <button
            onClick={handleOpenCreateModal}
            className="bg-brand-900 text-white px-6 py-3 rounded-2xl text-xs font-bold hover:bg-slate-800 transition-colors inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> Create First Note
          </button>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredNotes.map((note) => (
            <motion.div
              key={note.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white rounded-[28px] p-6 border border-slate-200 shadow-sm hover:border-slate-300 transition-all flex flex-col justify-between space-y-4 group"
            >
              {/* Note Header */}
              <div className="space-y-3">
                <div className="flex justify-between items-start gap-2">
                  <div className="flex items-center gap-2">
                    <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border ${getCategoryBadgeColor(note.category)}`}>
                      {note.category}
                    </span>
                    <span className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${getPriorityColor(note.priority)}`}>
                      {note.priority}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-400 font-mono">
                    {note.noteId}
                  </span>
                </div>

                <div>
                  <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                    <User className="w-4 h-4 text-brand-900" /> {note.workerName}
                    {note.employeeId && (
                      <span className="text-xs font-semibold text-slate-400 font-mono">
                        ({note.employeeId})
                      </span>
                    )}
                  </h3>
                  <div className="flex items-center gap-3 text-xs text-slate-500 mt-1">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" /> {note.date} {note.time}
                    </span>
                    <span>•</span>
                    <span className="font-medium text-slate-600">{note.department}</span>
                  </div>
                </div>

                {/* Content Box */}
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 text-xs text-slate-700 leading-relaxed font-normal whitespace-pre-wrap">
                  {note.notes}
                </div>
              </div>

              {/* Note Footer & Actions */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${
                    note.status === 'Worker Acknowledged' ? 'bg-emerald-500' :
                    note.status === 'Closed' ? 'bg-blue-500' : 'bg-amber-500'
                  }`} />
                  <span className="text-[11px] font-bold text-slate-600">
                    {note.status}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {/* PDF Export */}
                  <button
                    title="Export PDF"
                    onClick={() => generateWorkerNotePDF(note, config)}
                    className="p-2.5 text-slate-500 hover:text-brand-900 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  {/* Worker Acknowledge Button if open */}
                  {note.status === 'Open' && (
                    <button
                      onClick={() => handleOpenAckModal(note)}
                      className="px-3 py-1.5 bg-amber-50 text-amber-700 hover:bg-amber-100 border border-amber-200 rounded-xl text-xs font-bold transition-colors flex items-center gap-1"
                    >
                      <PenTool className="w-3.5 h-3.5" /> Sign Ack
                    </button>
                  )}

                  {/* Edit */}
                  <button
                    title="Edit Note"
                    onClick={() => handleOpenEditModal(note)}
                    className="p-2.5 text-slate-500 hover:text-brand-900 hover:bg-slate-100 rounded-xl transition-colors"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>

                  {/* Delete */}
                  <button
                    title="Delete Note"
                    onClick={() => setDeleteConfirmId(note.id)}
                    className="p-2.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <AnimatePresence>
        {deleteConfirmId && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-[32px] p-6 max-w-sm w-full space-y-4 shadow-2xl text-center"
            >
              <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-2xl flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-800">Confirm Deletion</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete this worker note? This action cannot be undone.
                </p>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setDeleteConfirmId(null)}
                  className="flex-1 py-3 text-slate-500 font-bold hover:bg-slate-100 rounded-xl text-xs transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDelete(deleteConfirmId)}
                  className="flex-1 py-3 bg-rose-600 text-white rounded-xl text-xs font-bold hover:bg-rose-700 transition-colors shadow-lg shadow-rose-600/20"
                >
                  Delete Record
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Create / Edit / Ack Modal */}
      <AnimatePresence>
        {showModal && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-white w-full max-w-2xl rounded-[36px] shadow-2xl overflow-hidden my-8 max-h-[90vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="bg-brand-900 text-white p-6 flex justify-between items-center shrink-0">
                <div>
                  <h3 className="text-xl font-bold">
                    {modalMode === 'create' ? 'Create Worker Note' :
                     modalMode === 'edit' ? 'Edit Worker Note' : 'Worker Acknowledgment'}
                  </h3>
                  <p className="text-xs text-brand-200 mt-0.5">
                    {modalMode === 'ack' ? 'Record worker digital signature' : 'Fill in operational details & feedback'}
                  </p>
                </div>
                <button
                  onClick={() => setShowModal(false)}
                  className="p-2 hover:bg-white/10 rounded-full transition-colors"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Modal Form Body */}
              <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto flex-1">
                {modalMode !== 'ack' && (
                  <>
                    {/* Worker Selection / Name Input */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Worker Name <span className="text-rose-500">*</span>
                        </label>
                        {staffList.length > 0 ? (
                          <select
                            required
                            value={workerName}
                            onChange={handleWorkerSelect}
                            className="w-full py-3 px-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-semibold text-slate-800"
                          >
                            <option value="">Select Worker from Roster...</option>
                            {staffList.map(s => (
                              <option key={s.id} value={s.name}>{s.name} {s.employeeId ? `(${s.employeeId})` : ''}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            required
                            placeholder="e.g. Joy Hossen"
                            value={workerName}
                            onChange={(e) => setWorkerName(e.target.value)}
                            className="w-full py-3 px-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-semibold text-slate-800"
                          />
                        )}
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Employee ID
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. MKS-104"
                          value={employeeId}
                          onChange={(e) => setEmployeeId(e.target.value)}
                          className="w-full py-3 px-4 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-semibold text-slate-800 font-mono"
                        />
                      </div>
                    </div>

                    {/* Department & Date */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1 md:col-span-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Department
                        </label>
                        <select
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          className="w-full py-3 px-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-800"
                        >
                          {DEPARTMENTS.map(d => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Date
                        </label>
                        <input
                          type="date"
                          value={noteDate}
                          onChange={(e) => setNoteDate(e.target.value)}
                          className="w-full py-3 px-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-800"
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Time
                        </label>
                        <input
                          type="time"
                          value={noteTime}
                          onChange={(e) => setNoteTime(e.target.value)}
                          className="w-full py-3 px-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-800"
                        />
                      </div>
                    </div>

                    {/* Category & Priority */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Category
                        </label>
                        <select
                          value={category}
                          onChange={(e) => setCategory(e.target.value as WorkerNoteCategory)}
                          className="w-full py-3 px-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800"
                        >
                          {CATEGORIES.map(c => (
                            <option key={c} value={c}>{c}</option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Priority Level
                        </label>
                        <div className="flex gap-2 pt-1">
                          {PRIORITIES.map(p => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setPriority(p)}
                              className={`flex-1 py-2.5 rounded-xl text-xs font-bold transition-all ${
                                priority === p 
                                ? getPriorityColor(p) + ' shadow-sm'
                                : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                              }`}
                            >
                              {p}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Notes Content */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                        Note Details & Instructions <span className="text-rose-500">*</span>
                      </label>
                      <textarea
                        required
                        rows={4}
                        placeholder="Describe the observation, training note, reminder, or safety feedback..."
                        value={noteContent}
                        onChange={(e) => setNoteContent(e.target.value)}
                        className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-900 focus:bg-white transition-all resize-none"
                      />
                    </div>

                    {/* Photo attachment system removed as requested */}

                    {/* Supervisor Signature Pad */}
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Supervisor Signature ({config?.supervisorName || BRAND.supervisorName})
                        </label>
                        {supSigCanvasRef.current && (
                          <button
                            type="button"
                            onClick={() => supSigCanvasRef.current?.clear()}
                            className="text-[10px] font-bold text-slate-400 hover:text-slate-600"
                          >
                            Clear Pad
                          </button>
                        )}
                      </div>
                      <div className="border border-slate-200 rounded-2xl bg-slate-50 overflow-hidden h-28 relative">
                        <SignatureCanvas
                          ref={supSigCanvasRef}
                          canvasProps={{ className: 'w-full h-full cursor-crosshair' }}
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Worker Acknowledgment Mode Pad */}
                {modalMode === 'ack' && (
                  <div className="space-y-4">
                    <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-800 space-y-1">
                      <p className="font-bold">Worker Declaration:</p>
                      <p>I acknowledge receipt and understanding of the notes/feedback issued above.</p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">
                          Worker Signature Pad ({selectedNote?.workerName})
                        </label>
                        {workerSigCanvasRef.current && (
                          <button
                            type="button"
                            onClick={() => workerSigCanvasRef.current?.clear()}
                            className="text-[10px] font-bold text-slate-400 hover:text-slate-600"
                          >
                            Clear Pad
                          </button>
                        )}
                      </div>
                      <div className="border-2 border-brand-900/20 rounded-2xl bg-slate-50 overflow-hidden h-36 relative">
                        <SignatureCanvas
                          ref={workerSigCanvasRef}
                          canvasProps={{ className: 'w-full h-full cursor-crosshair' }}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Submit Actions */}
                <div className="pt-4 flex gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="flex-1 py-4 text-slate-500 font-bold hover:bg-slate-100 rounded-2xl text-xs transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-[2] py-4 bg-brand-900 text-white rounded-2xl text-xs font-bold shadow-lg shadow-brand-900/20 active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {submitting ? <RefreshCcw className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    {modalMode === 'create' ? 'Save Note' : modalMode === 'edit' ? 'Update Note' : 'Confirm Acknowledgment'}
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
