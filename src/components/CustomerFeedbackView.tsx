import React, { useState, useEffect, useMemo } from 'react';
import { 
  MessageSquare, 
  Plus, 
  Search, 
  Filter, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Share2, 
  Download, 
  Calendar, 
  User, 
  MapPin, 
  Building, 
  Tag, 
  ShieldAlert, 
  ChevronRight, 
  X, 
  Save, 
  Archive, 
  RefreshCw, 
  TrendingUp, 
  ThumbsUp, 
  AlertTriangle,
  FileText
} from 'lucide-react';
import { format, isBefore, parseISO } from 'date-fns';
import { subscribeToCollection, addDocument, updateDocument, saveDocumentVerified, addDocumentVerified, deleteDocumentVerified } from '../services/db';
import { CustomerFeedback, FeedbackType, FeedbackSeverity, FeedbackStatus, Staff } from '../types';
import { logAuditEvent } from '../services/auditService';
import { generateFeedbackRecordPDF } from '../services/feedbackPdfService';
import { BRAND } from '../constants/brand';
import { useSaveTransaction, SaveButton, SaveStatusBanner, DeleteConfirmModal } from './common/SaveActionControls';
import { useUnsavedChanges } from '../context/UnsavedChangesContext';

const FEEDBACK_TYPES: FeedbackType[] = [
  'Complaint',
  'Positive Feedback',
  'Cleaning Quality',
  'Toilet Complaint',
  'Manpower',
  'Behaviour',
  'Safety',
  'Machine',
  'Chemical',
  'Service Delay',
  'Other'
];

const SEVERITIES: FeedbackSeverity[] = ['Low', 'Medium', 'High', 'Critical'];
const STATUSES: FeedbackStatus[] = ['NEW', 'OPEN', 'IN PROGRESS', 'FOLLOW-UP', 'RESOLVED', 'CLOSED'];

const INVESTIGATION_STATUSES = [
  'Pending Investigation',
  'Verified Valid',
  'Inconclusive',
  'Unsubstantiated',
  'Training Required'
] as const;

export default function CustomerFeedbackView() {
  const [feedbacks, setFeedbacks] = useState<CustomerFeedback[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Tabs
  const [activeTab, setActiveTab] = useState<'all' | 'complaints' | 'positive' | 'archived'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterCleaner, setFilterCleaner] = useState<string>('ALL');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingFeedback, setEditingFeedback] = useState<CustomerFeedback | null>(null);
  const [saving, setSaving] = useState(false);

  // Form State
  const [formData, setFormData] = useState<Partial<CustomerFeedback>>({
    date: format(new Date(), 'yyyy-MM-dd'),
    time: format(new Date(), 'HH:mm'),
    source: 'Customer',
    customerDept: '',
    areaLocation: '',
    feedbackType: 'Complaint',
    description: '',
    severity: 'Medium',
    reportedBy: 'MD JOY HOSSEN',
    assignedCleanerId: '',
    assignedCleanerName: '',
    investigationStatus: 'Pending Investigation',
    immediateAction: '',
    rootCause: '',
    correctiveAction: '',
    preventiveAction: '',
    followUpDate: '',
    status: 'NEW',
    supervisorNotes: '',
    attachmentRef: '',
    customerConfirmation: '',
    closureDate: '',
  });

  useEffect(() => {
    const unsubFeedback = subscribeToCollection('customerFeedback', (data) => {
      setFeedbacks(data as CustomerFeedback[]);
      setLoading(false);
    });

    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaffList(data as Staff[]);
    });

    return () => {
      unsubFeedback();
      unsubStaff();
    };
  }, []);

  // Generate Automatic Sequential ID (e.g. FB-2026-0001)
  const getNextFeedbackId = () => {
    const currentYear = format(new Date(), 'yyyy');
    const existingIds = feedbacks
      .map(f => f.feedbackId)
      .filter(id => id && id.startsWith(`FB-${currentYear}-`));
    
    let maxNum = 0;
    existingIds.forEach(id => {
      const parts = id.split('-');
      if (parts.length === 3) {
        const num = parseInt(parts[2], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    });
    const nextNum = String(maxNum + 1).padStart(4, '0');
    return `FB-${currentYear}-${nextNum}`;
  };

  const handleOpenNew = () => {
    setEditingFeedback(null);
    setFormData({
      feedbackId: getNextFeedbackId(),
      date: format(new Date(), 'yyyy-MM-dd'),
      time: format(new Date(), 'HH:mm'),
      source: 'Customer',
      customerDept: '',
      areaLocation: '',
      feedbackType: 'Complaint',
      description: '',
      severity: 'Medium',
      reportedBy: BRAND.supervisorName,
      assignedCleanerId: '',
      assignedCleanerName: '',
      investigationStatus: 'Pending Investigation',
      immediateAction: '',
      rootCause: '',
      correctiveAction: '',
      preventiveAction: '',
      followUpDate: '',
      status: 'NEW',
      supervisorNotes: '',
      attachmentRef: '',
      customerConfirmation: '',
      closureDate: '',
      isArchived: false
    });
    setShowModal(true);
  };

  const handleOpenEdit = (fb: CustomerFeedback) => {
    setEditingFeedback(fb);
    setFormData({ ...fb });
    setShowModal(true);
  };

  const { 
    status: saveStatus, 
    executeSave, 
    retrySave, 
    errorMessage 
  } = useSaveTransaction(async () => {
    if (!formData.description?.trim()) {
      throw new Error('Description is required');
    }

    if (editingFeedback) {
      const res = await saveDocumentVerified('customerFeedback', editingFeedback.id, {
        ...formData,
        updatedAt: new Date()
      }, {
        module: 'Feedback',
        action: 'UPDATE',
        user: BRAND.supervisorName,
        details: `Updated feedback ticket: ${formData.status}`
      });
      setShowModal(false);
      return res;
    } else {
      const newFbId = formData.feedbackId || getNextFeedbackId();
      const res = await addDocumentVerified('customerFeedback', {
        ...formData,
        feedbackId: newFbId,
        isArchived: false,
        createdAt: new Date(),
        updatedAt: new Date()
      }, {
        module: 'Feedback',
        action: 'CREATE',
        user: BRAND.supervisorName,
        details: `Created feedback (${formData.feedbackType})`
      });
      setShowModal(false);
      return res;
    }
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSave();
  };

  const handleArchive = async (fb: CustomerFeedback) => {
    const updatedStatus = !fb.isArchived;
    await updateDocument('customerFeedback', fb.id, { isArchived: updatedStatus });
    await logAuditEvent(
      updatedStatus ? 'ARCHIVE' : 'RESTORE',
      'Feedback',
      fb.feedbackId,
      `Feedback ${fb.feedbackId}`,
      BRAND.supervisorName,
      updatedStatus ? 'Archived record' : 'Restored record'
    );
  };

  const handleQuickStatusChange = async (fb: CustomerFeedback, newStatus: FeedbackStatus) => {
    const closureDate = newStatus === 'CLOSED' ? format(new Date(), 'yyyy-MM-dd') : (fb.closureDate || '');
    await updateDocument('customerFeedback', fb.id, { 
      status: newStatus,
      closureDate 
    });
    await logAuditEvent(
      'STATUS_CHANGE',
      'Feedback',
      fb.feedbackId,
      `Feedback ${fb.feedbackId}`,
      BRAND.supervisorName,
      `Changed status to ${newStatus}`
    );
  };

  const handleDownloadPDF = (fb: CustomerFeedback) => {
    const doc = generateFeedbackRecordPDF(fb);
    doc.save(`Feedback_${fb.feedbackId || 'Record'}.pdf`);
  };

  const handleShareWhatsApp = (fb: CustomerFeedback) => {
    const text = 
      `*${BRAND.name} - FEEDBACK & COMPLAINT NOTICE*\n` +
      `*ID:* ${fb.feedbackId}\n` +
      `*Type:* ${fb.feedbackType} (${fb.severity} Priority)\n` +
      `*Area:* ${fb.areaLocation || 'N/A'}\n` +
      `*Status:* ${fb.status}\n` +
      `*Details:* ${fb.description}\n` +
      `*Assigned:* ${fb.assignedCleanerName || 'Team'}\n` +
      `*Immediate Action:* ${fb.immediateAction || 'Taken'}\n` +
      `*Follow-up:* ${fb.followUpDate || 'Pending'}\n` +
      `*Supervisor:* ${BRAND.supervisorName}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Metrics
  const metrics = useMemo(() => {
    const active = feedbacks.filter(f => !f.isArchived);
    const total = active.length;
    const open = active.filter(f => f.status === 'NEW' || f.status === 'OPEN').length;
    const inProgress = active.filter(f => f.status === 'IN PROGRESS' || f.status === 'FOLLOW-UP').length;
    const resolved = active.filter(f => f.status === 'RESOLVED').length;
    const closed = active.filter(f => f.status === 'CLOSED').length;
    const positive = active.filter(f => f.feedbackType === 'Positive Feedback').length;
    const complaints = active.filter(f => f.feedbackType === 'Complaint' || f.feedbackType === 'Toilet Complaint' || f.feedbackType === 'Cleaning Quality').length;
    
    // Overdue Follow-ups
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const overdueFollowUps = active.filter(f => 
      f.status !== 'CLOSED' && 
      f.status !== 'RESOLVED' && 
      f.followUpDate && 
      f.followUpDate < todayStr
    ).length;

    return { total, open, inProgress, resolved, closed, positive, complaints, overdueFollowUps };
  }, [feedbacks]);

  // Filtered List
  const filteredFeedbacks = useMemo(() => {
    return feedbacks.filter(fb => {
      // Tab filter
      if (activeTab === 'archived' && !fb.isArchived) return false;
      if (activeTab !== 'archived' && fb.isArchived) return false;
      if (activeTab === 'complaints' && fb.feedbackType === 'Positive Feedback') return false;
      if (activeTab === 'positive' && fb.feedbackType !== 'Positive Feedback') return false;

      // Status
      if (filterStatus !== 'ALL' && fb.status !== filterStatus) return false;

      // Type
      if (filterType !== 'ALL' && fb.feedbackType !== filterType) return false;

      // Cleaner
      if (filterCleaner !== 'ALL' && fb.assignedCleanerId !== filterCleaner && fb.assignedCleanerName !== filterCleaner) return false;

      // Search
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const match = 
          (fb.feedbackId || '').toLowerCase().includes(q) ||
          (fb.description || '').toLowerCase().includes(q) ||
          (fb.customerDept || '').toLowerCase().includes(q) ||
          (fb.areaLocation || '').toLowerCase().includes(q) ||
          (fb.assignedCleanerName || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [feedbacks, activeTab, filterStatus, filterType, filterCleaner, searchTerm]);

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-2xl bg-blue-50 text-blue-700">
              <MessageSquare className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
              Customer Feedback & Complaints
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Track customer complaints, positive acknowledgements, investigation status, and corrective action protocol.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={handleOpenNew}
            className="w-full sm:w-auto px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>+ Log Feedback</span>
          </button>
        </div>
      </div>

      {/* KPI Dashboard Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Tickets</p>
          <p className="text-xl font-extrabold text-slate-900 mt-1">{metrics.total}</p>
          <div className="text-[10px] text-slate-500 mt-0.5">All active</div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-rose-100 bg-rose-50/20 shadow-xs">
          <p className="text-[10px] font-bold text-rose-500 uppercase tracking-wider">Open / New</p>
          <p className="text-xl font-extrabold text-rose-600 mt-1">{metrics.open}</p>
          <div className="text-[10px] text-rose-500 mt-0.5">Needs action</div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-amber-100 bg-amber-50/20 shadow-xs">
          <p className="text-[10px] font-bold text-amber-500 uppercase tracking-wider">In Progress</p>
          <p className="text-xl font-extrabold text-amber-600 mt-1">{metrics.inProgress}</p>
          <div className="text-[10px] text-amber-500 mt-0.5">Under investigation</div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-emerald-100 bg-emerald-50/20 shadow-xs">
          <p className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider">Resolved</p>
          <p className="text-xl font-extrabold text-emerald-600 mt-1">{metrics.resolved}</p>
          <div className="text-[10px] text-emerald-500 mt-0.5">Corrected</div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Closed</p>
          <p className="text-xl font-extrabold text-slate-700 mt-1">{metrics.closed}</p>
          <div className="text-[10px] text-slate-400 mt-0.5">Archived history</div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-blue-100 bg-blue-50/20 shadow-xs">
          <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">Positive</p>
          <p className="text-xl font-extrabold text-blue-700 mt-1">{metrics.positive}</p>
          <div className="text-[10px] text-blue-500 mt-0.5">Praise & Commends</div>
        </div>

        <div className="bg-white p-3.5 rounded-2xl border border-orange-100 bg-orange-50/20 shadow-xs">
          <p className="text-[10px] font-bold text-orange-600 uppercase tracking-wider">Complaints</p>
          <p className="text-xl font-extrabold text-orange-600 mt-1">{metrics.complaints}</p>
          <div className="text-[10px] text-orange-500 mt-0.5">Deficiencies</div>
        </div>

        <div className={`p-3.5 rounded-2xl border shadow-xs ${
          metrics.overdueFollowUps > 0 ? 'bg-red-50 border-red-200 text-red-700' : 'bg-white border-slate-200/80'
        }`}>
          <p className="text-[10px] font-bold uppercase tracking-wider">Overdue</p>
          <p className="text-xl font-extrabold mt-1">{metrics.overdueFollowUps}</p>
          <div className="text-[10px] mt-0.5">Follow-ups past due</div>
        </div>
      </div>

      {/* Tabs & Filters */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200/80 space-y-3">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3 overflow-x-auto text-xs">
          <button
            onClick={() => setActiveTab('all')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'all' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            All Tickets ({metrics.total})
          </button>
          <button
            onClick={() => setActiveTab('complaints')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'complaints' ? 'bg-orange-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Complaints ({metrics.complaints})
          </button>
          <button
            onClick={() => setActiveTab('positive')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'positive' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Positive Feedback ({metrics.positive})
          </button>
          <button
            onClick={() => setActiveTab('archived')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'archived' ? 'bg-slate-700 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Archived History
          </button>
        </div>

        {/* Filter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search ID, area, customer, cleaner..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Status Filter */}
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="ALL">All Statuses</option>
            {STATUSES.map(st => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>

          {/* Type Filter */}
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="ALL">All Categories</option>
            {FEEDBACK_TYPES.map(tp => (
              <option key={tp} value={tp}>{tp}</option>
            ))}
          </select>

          {/* Cleaner Filter */}
          <select
            value={filterCleaner}
            onChange={(e) => setFilterCleaner(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="ALL">All Cleaners</option>
            {staffList.map(st => (
              <option key={st.id} value={st.id}>{st.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Ticket List */}
      <div className="space-y-3">
        {loading ? (
          <div className="p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-200">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
            <p className="text-xs font-bold text-slate-600">Loading Customer Feedback Log...</p>
          </div>
        ) : filteredFeedbacks.length === 0 ? (
          <div className="p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-200">
            <MessageSquare className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-bold text-slate-700">No Feedback Tickets Found</p>
            <p className="text-xs text-slate-400 mt-1">
              {searchTerm ? 'No results match your search criteria.' : 'No feedback entries logged for this selection.'}
            </p>
            <button
              onClick={handleOpenNew}
              className="mt-4 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 inline-flex items-center gap-2"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log First Ticket</span>
            </button>
          </div>
        ) : (
          filteredFeedbacks.map((fb) => {
            const isOverdue = 
              fb.status !== 'CLOSED' && 
              fb.status !== 'RESOLVED' && 
              fb.followUpDate && 
              fb.followUpDate < format(new Date(), 'yyyy-MM-dd');

            return (
              <div
                key={fb.id}
                className={`bg-white rounded-3xl p-4 sm:p-5 border transition-all hover:shadow-md ${
                  fb.severity === 'Critical' ? 'border-red-200' :
                  fb.status === 'CLOSED' ? 'border-slate-200 bg-slate-50/40 opacity-90' :
                  'border-slate-200/90'
                }`}
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-extrabold text-sm text-slate-900 bg-slate-100 px-2.5 py-1 rounded-xl">
                      {fb.feedbackId}
                    </span>
                    <span className={`text-[11px] font-extrabold px-2.5 py-1 rounded-xl uppercase ${
                      fb.feedbackType === 'Positive Feedback' ? 'bg-emerald-50 text-emerald-700' :
                      fb.feedbackType === 'Complaint' || fb.feedbackType === 'Toilet Complaint' ? 'bg-rose-50 text-rose-700' :
                      'bg-blue-50 text-blue-700'
                    }`}>
                      {fb.feedbackType}
                    </span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-lg ${
                      fb.severity === 'Critical' ? 'bg-red-100 text-red-700' :
                      fb.severity === 'High' ? 'bg-amber-100 text-amber-800' :
                      'bg-slate-100 text-slate-600'
                    }`}>
                      {fb.severity} Severity
                    </span>
                    {isOverdue && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-600 text-white flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Overdue Follow-up
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 self-end sm:self-auto">
                    {/* Status Dropdown */}
                    <select
                      value={fb.status}
                      onChange={(e) => handleQuickStatusChange(fb, e.target.value as FeedbackStatus)}
                      className={`text-xs font-extrabold px-2.5 py-1 rounded-xl border focus:outline-none cursor-pointer ${
                        fb.status === 'CLOSED' || fb.status === 'RESOLVED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                        fb.status === 'IN PROGRESS' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                        'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {STATUSES.map(st => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>

                    <button
                      onClick={() => handleDownloadPDF(fb)}
                      title="Download PDF"
                      className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleShareWhatsApp(fb)}
                      title="Share via WhatsApp"
                      className="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleOpenEdit(fb)}
                      className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-blue-600 hover:text-white font-bold text-xs text-slate-700 transition-colors"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleArchive(fb)}
                      title={fb.isArchived ? 'Restore' : 'Archive'}
                      className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Body Content */}
                <div className="py-3">
                  <p className="text-sm font-medium text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {fb.description}
                  </p>

                  {/* Actions Matrix if logged */}
                  {(fb.immediateAction || fb.correctiveAction || fb.preventiveAction) && (
                    <div className="mt-3 p-3 bg-slate-50 rounded-2xl border border-slate-200/60 text-xs space-y-1.5">
                      {fb.immediateAction && (
                        <p className="text-slate-700">
                          <strong className="text-slate-900">Immediate Action:</strong> {fb.immediateAction}
                        </p>
                      )}
                      {fb.correctiveAction && (
                        <p className="text-slate-700">
                          <strong className="text-slate-900">Corrective Action (CA):</strong> {fb.correctiveAction}
                        </p>
                      )}
                      {fb.preventiveAction && (
                        <p className="text-slate-700">
                          <strong className="text-slate-900">Preventive Action (PA):</strong> {fb.preventiveAction}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Footer Metadata */}
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {fb.date} {fb.time || ''}
                    </span>
                    <span className="flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      {fb.areaLocation || 'General Area'}
                    </span>
                    {fb.customerDept && (
                      <span className="flex items-center gap-1">
                        <Building className="w-3.5 h-3.5 text-slate-400" />
                        {fb.customerDept}
                      </span>
                    )}
                    {fb.assignedCleanerName && (
                      <span className="flex items-center gap-1 font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                        <User className="w-3 h-3 text-slate-500" />
                        Cleaner: {fb.assignedCleanerName}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {fb.investigationStatus && (
                      <span className="font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md text-[10px]">
                        {fb.investigationStatus}
                      </span>
                    )}
                    {fb.followUpDate && (
                      <span className="text-[10px] text-slate-500 font-medium">
                        Follow-up: {fb.followUpDate}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold">
                  {editingFeedback ? `Edit Ticket (${formData.feedbackId})` : 'Log New Customer Feedback'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Record complaints, praise, root cause investigation, and CAPA corrective measures.
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-xl bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              {/* Row 1: ID, Date, Time */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Feedback ID</label>
                  <input
                    type="text"
                    disabled
                    value={formData.feedbackId || ''}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl font-mono text-slate-700 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={formData.date || ''}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Time</label>
                  <input
                    type="time"
                    value={formData.time || ''}
                    onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Row 2: Type, Severity, Source */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Feedback Type</label>
                  <select
                    value={formData.feedbackType}
                    onChange={(e) => setFormData({ ...formData, feedbackType: e.target.value as FeedbackType })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {FEEDBACK_TYPES.map(tp => (
                      <option key={tp} value={tp}>{tp}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Severity</label>
                  <select
                    value={formData.severity}
                    onChange={(e) => setFormData({ ...formData, severity: e.target.value as FeedbackSeverity })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {SEVERITIES.map(sv => (
                      <option key={sv} value={sv}>{sv}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Source</label>
                  <select
                    value={formData.source}
                    onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <option value="Customer">Customer</option>
                    <option value="Management">Management</option>
                    <option value="Floor Walk / Self-Identified">Floor Walk / Inspection</option>
                    <option value="Cleaner">Cleaner</option>
                    <option value="Supervisor">Supervisor</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              {/* Row 3: Customer/Dept, Area */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Customer / Department</label>
                  <input
                    type="text"
                    placeholder="e.g. MKS Facilities, HR Block, Production Line 2"
                    value={formData.customerDept || ''}
                    onChange={(e) => setFormData({ ...formData, customerDept: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Area / Location</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Male Toilet Level 2, Cleanroom Airlock, Office Corridor"
                    value={formData.areaLocation || ''}
                    onChange={(e) => setFormData({ ...formData, areaLocation: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Description of Feedback / Complaint <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Clearly describe the observation, complaint, or positive remark..."
                  value={formData.description || ''}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {/* Row 4: Link Cleaner & Investigation Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200/70">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Link Cleaner (Optional)
                  </label>
                  <select
                    value={formData.assignedCleanerId || ''}
                    onChange={(e) => {
                      const sel = staffList.find(st => st.id === e.target.value);
                      setFormData({
                        ...formData,
                        assignedCleanerId: e.target.value,
                        assignedCleanerName: sel ? sel.name : ''
                      });
                    }}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl"
                  >
                    <option value="">-- No Specific Cleaner (General Team) --</option>
                    {staffList.map(st => (
                      <option key={st.id} value={st.id}>{st.name} ({st.standardArea || 'Site'})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Investigation / Verification Status
                  </label>
                  <select
                    value={formData.investigationStatus || 'Pending Investigation'}
                    onChange={(e) => setFormData({ ...formData, investigationStatus: e.target.value as any })}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-bold"
                  >
                    {INVESTIGATION_STATUSES.map(inv => (
                      <option key={inv} value={inv}>{inv}</option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-400 mt-1">
                    Complaints are treated objectively until investigated on site.
                  </p>
                </div>
              </div>

              {/* CAPA Section */}
              <div className="space-y-3 pt-1">
                <p className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                  Corrective & Preventive Action (CAPA)
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Immediate Action</label>
                    <input
                      type="text"
                      placeholder="e.g. Cleaned and sanitized area within 15 minutes"
                      value={formData.immediateAction || ''}
                      onChange={(e) => setFormData({ ...formData, immediateAction: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Root Cause</label>
                    <input
                      type="text"
                      placeholder="e.g. Heavy unexpected foot traffic / delay during shift hand-over"
                      value={formData.rootCause || ''}
                      onChange={(e) => setFormData({ ...formData, rootCause: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Corrective Action (CA)</label>
                    <input
                      type="text"
                      placeholder="e.g. Re-stocked soap dispensers and performed deep scrub"
                      value={formData.correctiveAction || ''}
                      onChange={(e) => setFormData({ ...formData, correctiveAction: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Preventive Action (PA)</label>
                    <input
                      type="text"
                      placeholder="e.g. Scheduled 2-hourly checkpoint and refreshed toilet protocol"
                      value={formData.preventiveAction || ''}
                      onChange={(e) => setFormData({ ...formData, preventiveAction: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* Status, Follow-up, Closure */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Current Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => {
                      const newStatus = e.target.value as FeedbackStatus;
                      const closureDate = newStatus === 'CLOSED' ? format(new Date(), 'yyyy-MM-dd') : (formData.closureDate || '');
                      setFormData({ ...formData, status: newStatus, closureDate });
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Follow-up Date</label>
                  <input
                    type="date"
                    value={formData.followUpDate || ''}
                    onChange={(e) => setFormData({ ...formData, followUpDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Closure Date</label>
                  <input
                    type="date"
                    value={formData.closureDate || ''}
                    onChange={(e) => setFormData({ ...formData, closureDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Supervisor Notes & Customer Confirmation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Supervisor Notes</label>
                  <input
                    type="text"
                    placeholder="Internal remarks for Nettoyage Station..."
                    value={formData.supervisorNotes || ''}
                    onChange={(e) => setFormData({ ...formData, supervisorNotes: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Customer Confirmation / Sign-off</label>
                  <input
                    type="text"
                    placeholder="e.g. Confirmed resolved with Facilities PIC by phone/email"
                    value={formData.customerConfirmation || ''}
                    onChange={(e) => setFormData({ ...formData, customerConfirmation: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Form Buttons */}
              <div className="pt-4 border-t border-slate-200 flex flex-col gap-3">
                <SaveStatusBanner
                  status={saveStatus}
                  errorMessage={errorMessage}
                  onRetry={retrySave}
                />
                
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 text-xs transition-colors"
                  >
                    Cancel
                  </button>
                  <SaveButton
                    status={saveStatus}
                    idleLabel="Save Feedback Ticket"
                    savingLabel="Saving to Database..."
                    savedLabel="✓ Saved Ticket"
                    errorLabel="✕ Can't Save (Retry)"
                    className="py-2.5 px-6 rounded-xl text-xs font-bold"
                  />
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
