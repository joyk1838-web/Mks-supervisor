import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ClipboardList, 
  Plus, 
  Search, 
  Filter, 
  Download, 
  Share2, 
  Printer, 
  FileSpreadsheet, 
  FileText, 
  Clock, 
  Calendar, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Bell, 
  MapPin, 
  Building2, 
  User, 
  Tag, 
  ChevronRight, 
  X, 
  Edit3, 
  Trash2, 
  RefreshCw, 
  MessageSquare, 
  ExternalLink, 
  Upload, 
  ShieldCheck, 
  Eye, 
  Check, 
  Copy, 
  DollarSign, 
  Hash, 
  Layers, 
  ArrowUpDown,
  Send
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { 
  OperationalRequest, 
  RequestType, 
  RequestPriority, 
  RequestDepartment, 
  OperationalRequestStatus, 
  RequestFollowUp 
} from '../types';
import { 
  subscribeToCollection, 
  saveDocumentVerified, 
  deleteDocumentVerified, 
  setDocument,
  triggerGlobalSyncRefresh
} from '../services/db';
import { BRAND } from '../constants/brand';
import { getSystemToday, getSystemTime, formatDateKL } from '../utils/timezone';
import { generateOperationalRequestPDF, generateRequestSummaryReportPDF } from '../services/requestPdfService';
import { INITIAL_OPERATIONAL_REQUESTS } from '../constants/requestSeedData';

const REQUEST_TYPES: RequestType[] = [
  'PRODUCT / CONSUMABLE',
  'PURCHASE / ORDER',
  'MAINTENANCE',
  'ELECTRICAL',
  'PLUMBING',
  'MACHINE / EQUIPMENT',
  'REPAIR',
  'REPLACEMENT',
  'PPE',
  'MANPOWER',
  'FACILITIES',
  'IT',
  'CUSTOMER REQUEST',
  'APPROVAL',
  'OTHER'
];

const REQUEST_DEPARTMENTS: RequestDepartment[] = [
  'MANAGEMENT',
  'FACILITIES',
  'MAINTENANCE',
  'PURCHASING',
  'CUSTOMER',
  'IT',
  'HR',
  'OTHER'
];

const REQUEST_PRIORITIES: RequestPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];

const ALL_STATUSES: OperationalRequestStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'PENDING',
  'ACKNOWLEDGED',
  'IN PROGRESS',
  'WAITING FOR APPROVAL',
  'WAITING FOR PURCHASE',
  'WAITING FOR PART',
  'WAITING FOR CONTRACTOR',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
  'OVERDUE'
];

export default function RequestManagementView() {
  const [requests, setRequests] = useState<OperationalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('ALL');
  const [selectedPriority, setSelectedPriority] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [quickFilter, setQuickFilter] = useState<'ALL' | 'TODAY' | 'OVERDUE' | 'FOLLOWUP_DUE' | 'HIGH_PRIORITY'>('ALL');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showPdfPreviewModal, setShowPdfPreviewModal] = useState(false);

  // Active record states
  const [activeRequest, setActiveRequest] = useState<OperationalRequest | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfPreviewTitle, setPdfPreviewTitle] = useState('');
  const [copySuccess, setCopySuccess] = useState(false);

  // Form states
  const [formData, setFormData] = useState<Partial<OperationalRequest>>({
    requestDate: getSystemToday(),
    requestorName: BRAND.supervisorName,
    requestorDepartment: 'Operations / Cleaning',
    requestType: 'PRODUCT / CONSUMABLE',
    title: '',
    description: '',
    location: '',
    priority: 'NORMAL',
    itemOrWork: '',
    quantity: '1',
    unit: 'pcs',
    estimatedCost: '',
    requiredByDate: '',
    assignedDepartment: 'FACILITIES',
    assignedPerson: '',
    attachmentUrl: '',
    attachmentName: '',
    remarks: '',
    status: 'SUBMITTED',
    nextFollowUpDate: '',
    nextFollowUpTime: '',
    reminderNote: ''
  });

  // Follow-up form states
  const [followUpDate, setFollowUpDate] = useState(getSystemToday());
  const [followUpTime, setFollowUpTime] = useState(getSystemTime());
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpNextDate, setFollowUpNextDate] = useState('');
  const [followUpNextTime, setFollowUpNextTime] = useState('10:00');
  const [followUpNewStatus, setFollowUpNewStatus] = useState<OperationalRequestStatus | ''>('');

  // Complete form states
  const [completeDate, setCompleteDate] = useState(getSystemToday());
  const [completeBy, setCompleteBy] = useState(BRAND.supervisorName);
  const [completeNotes, setCompleteNotes] = useState('');

  // 1. Subscribe to Firestore collection
  useEffect(() => {
    const unsubscribe = subscribeToCollection('operationalRequests', async (data) => {
      if (data && data.length > 0) {
        // Sort by createdAt / date descending
        const sorted = (data as OperationalRequest[]).sort((a, b) => {
          const dateA = a.requestDate || '';
          const dateB = b.requestDate || '';
          if (dateB !== dateA) return dateB.localeCompare(dateA);
          return (b.requestId || '').localeCompare(a.requestId || '');
        });
        setRequests(sorted);
        setLoading(false);
      } else {
        // Seed default items if collection is empty
        try {
          for (const item of INITIAL_OPERATIONAL_REQUESTS) {
            await setDocument('operationalRequests', item.id, item);
          }
        } catch (e) {
          console.error('Error seeding initial operational requests:', e);
        }
        setRequests(INITIAL_OPERATIONAL_REQUESTS);
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // Calculate Next Sequential Request ID
  const generateNextRequestId = (): string => {
    const year = new Date().getFullYear();
    const prefix = `REQ-${year}-`;
    const existingNumbers = requests
      .map(r => {
        if (r.requestId && r.requestId.startsWith(prefix)) {
          const numPart = parseInt(r.requestId.replace(prefix, ''), 10);
          return isNaN(numPart) ? 0 : numPart;
        }
        return 0;
      })
      .filter(n => n > 0);

    const nextNum = existingNumbers.length > 0 ? Math.max(...existingNumbers) + 1 : 126;
    return `${prefix}${String(nextNum).padStart(5, '0')}`;
  };

  // Open Create Modal
  const handleOpenCreate = () => {
    const nextId = generateNextRequestId();
    setFormData({
      requestId: nextId,
      requestDate: getSystemToday(),
      requestorName: BRAND.supervisorName,
      requestorDepartment: 'Operations / Cleaning',
      requestType: 'PRODUCT / CONSUMABLE',
      title: '',
      description: '',
      location: '',
      priority: 'NORMAL',
      itemOrWork: '',
      quantity: '1',
      unit: 'pcs',
      estimatedCost: '',
      requiredByDate: '',
      assignedDepartment: 'FACILITIES',
      assignedPerson: '',
      attachmentUrl: '',
      attachmentName: '',
      remarks: '',
      status: 'SUBMITTED',
      nextFollowUpDate: '',
      nextFollowUpTime: '',
      reminderNote: '',
      followUps: []
    });
    setShowCreateModal(true);
  };

  // Save New / Edited Request
  const handleSaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.title?.trim() || !formData.location?.trim()) {
      alert('Please fill in Request Title and Area / Location.');
      return;
    }

    try {
      const docId = activeRequest ? activeRequest.id : `req-${Date.now()}`;
      const requestPayload: OperationalRequest = {
        id: docId,
        requestId: formData.requestId || generateNextRequestId(),
        requestDate: formData.requestDate || getSystemToday(),
        requestorName: formData.requestorName || BRAND.supervisorName,
        requestorDepartment: formData.requestorDepartment || 'Operations / Cleaning',
        requestType: formData.requestType as RequestType || 'OTHER',
        title: formData.title.trim(),
        description: formData.description?.trim() || '',
        location: formData.location.trim(),
        priority: formData.priority as RequestPriority || 'NORMAL',
        itemOrWork: formData.itemOrWork?.trim() || formData.title.trim(),
        quantity: formData.quantity || 1,
        unit: formData.unit || 'pcs',
        estimatedCost: formData.estimatedCost ? Number(formData.estimatedCost) : undefined,
        requiredByDate: formData.requiredByDate || '',
        assignedDepartment: formData.assignedDepartment as RequestDepartment || 'FACILITIES',
        assignedPerson: formData.assignedPerson?.trim() || '',
        attachmentUrl: formData.attachmentUrl || '',
        attachmentName: formData.attachmentName || '',
        remarks: formData.remarks?.trim() || '',
        status: formData.status as OperationalRequestStatus || 'SUBMITTED',
        latestFollowUpDate: activeRequest?.latestFollowUpDate || '',
        latestFollowUpTime: activeRequest?.latestFollowUpTime || '',
        nextFollowUpDate: formData.nextFollowUpDate || activeRequest?.nextFollowUpDate || '',
        nextFollowUpTime: formData.nextFollowUpTime || activeRequest?.nextFollowUpTime || '',
        reminderNote: formData.reminderNote || activeRequest?.reminderNote || '',
        followUps: activeRequest?.followUps || [],
        businessDate: getSystemToday()
      };

      await saveDocumentVerified('operationalRequests', docId, requestPayload, {
        module: 'REQUEST_MANAGEMENT',
        action: activeRequest ? 'UPDATE' : 'CREATE',
        user: BRAND.supervisorName,
        details: `Saved request ${requestPayload.requestId}: ${requestPayload.title}`
      });

      setShowCreateModal(false);
      setActiveRequest(null);
    } catch (err) {
      console.error('Failed to save request:', err);
      alert('Could not save request. Please try again.');
    }
  };

  // Open Follow-up Modal
  const handleOpenFollowUp = (req: OperationalRequest) => {
    setActiveRequest(req);
    setFollowUpDate(getSystemToday());
    setFollowUpTime(getSystemTime());
    setFollowUpNote('');
    setFollowUpNextDate(req.nextFollowUpDate || '');
    setFollowUpNextTime(req.nextFollowUpTime || '10:00');
    setFollowUpNewStatus(req.status === 'SUBMITTED' || req.status === 'PENDING' ? 'IN PROGRESS' : req.status);
    setShowFollowUpModal(true);
  };

  // Save Follow-up
  const handleSaveFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRequest) return;
    if (!followUpNote.trim()) {
      alert('Please enter a follow-up note.');
      return;
    }

    const currentFollowUps = activeRequest.followUps || [];
    const newFollowUp: RequestFollowUp = {
      id: `fu-${Date.now()}`,
      followUpNumber: currentFollowUps.length + 1,
      date: followUpDate,
      time: followUpTime,
      note: followUpNote.trim(),
      recordedBy: BRAND.supervisorName,
      nextFollowUpDate: followUpNextDate || undefined,
      nextFollowUpTime: followUpNextTime || undefined,
      createdAt: new Date().toISOString()
    };

    const updatedFollowUps = [...currentFollowUps, newFollowUp];
    const newStatus = followUpNewStatus || activeRequest.status;

    const updatedRequest: OperationalRequest = {
      ...activeRequest,
      followUps: updatedFollowUps,
      latestFollowUpDate: followUpDate,
      latestFollowUpTime: followUpTime,
      nextFollowUpDate: followUpNextDate || '',
      nextFollowUpTime: followUpNextTime || '',
      reminderNote: followUpNote.trim(),
      status: newStatus,
      updatedAt: new Date().toISOString()
    };

    try {
      await saveDocumentVerified('operationalRequests', activeRequest.id, updatedRequest, {
        module: 'REQUEST_MANAGEMENT',
        action: 'FOLLOW_UP',
        user: BRAND.supervisorName,
        details: `Added Follow-up #${newFollowUp.followUpNumber} for ${activeRequest.requestId}`
      });

      setShowFollowUpModal(false);
      setActiveRequest(updatedRequest); // update open detail if any
    } catch (err) {
      console.error('Failed to save follow-up:', err);
      alert('Error saving follow-up. Please try again.');
    }
  };

  // Open Completion Modal (Authorized only)
  const handleOpenComplete = (req: OperationalRequest) => {
    setActiveRequest(req);
    setCompleteDate(getSystemToday());
    setCompleteBy(BRAND.supervisorName);
    setCompleteNotes('');
    setShowCompleteModal(true);
  };

  // Complete Request
  const handleConfirmComplete = async () => {
    if (!activeRequest) return;
    if (!completeNotes.trim()) {
      alert('Please enter closure / completion verification notes.');
      return;
    }

    const updatedRequest: OperationalRequest = {
      ...activeRequest,
      status: 'COMPLETED',
      completedDate: completeDate,
      completedBy: completeBy,
      completionNotes: completeNotes.trim(),
      nextFollowUpDate: '',
      nextFollowUpTime: '',
      updatedAt: new Date().toISOString()
    };

    try {
      await saveDocumentVerified('operationalRequests', activeRequest.id, updatedRequest, {
        module: 'REQUEST_MANAGEMENT',
        action: 'COMPLETE',
        user: completeBy,
        details: `Closed request ${activeRequest.requestId} by ${completeBy}`
      });

      setShowCompleteModal(false);
      setActiveRequest(updatedRequest);
    } catch (err) {
      console.error('Failed to complete request:', err);
      alert('Failed to close request.');
    }
  };

  // Delete Request
  const handleDeleteRequest = async () => {
    if (!activeRequest) return;
    try {
      await deleteDocumentVerified('operationalRequests', activeRequest.id, {
        module: 'REQUEST_MANAGEMENT',
        action: 'DELETE',
        user: BRAND.supervisorName,
        details: `Deleted request ${activeRequest.requestId}`
      });
      setShowDeleteModal(false);
      setShowDetailModal(false);
      setActiveRequest(null);
    } catch (err) {
      console.error('Failed to delete request:', err);
      alert('Failed to delete request.');
    }
  };

  // Image Upload Handler (Base64)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      alert('File size exceeds 2MB limit. Please choose a smaller photo.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setFormData(prev => ({
        ...prev,
        attachmentUrl: reader.result as string,
        attachmentName: file.name
      }));
    };
    reader.readAsDataURL(file);
  };

  // WhatsApp Share Generator
  const generateWhatsAppMessage = (req: OperationalRequest): string => {
    const lines = [
      `*MKS OPS — OPERATIONAL REQUEST*`,
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `*ID:* ${req.requestId}`,
      `*Title:* ${req.title}`,
      `*Type:* ${req.requestType}`,
      `*Location:* ${req.location}`,
      `*Priority:* ${req.priority}`,
      `*Status:* ${req.status}`,
      `*Responsible Dept:* ${req.assignedDepartment}`,
      `*Item/Work:* ${req.itemOrWork || req.title} (${req.quantity || 1} ${req.unit || 'pcs'})`,
      req.requiredByDate ? `*Required By:* ${req.requiredByDate}` : '',
      `*Requested By:* ${req.requestorName} (${req.requestDate})`,
      req.description ? `\n*Details:* ${req.description}` : '',
      req.latestFollowUpDate ? `\n*Latest Follow-up (${req.latestFollowUpDate}):* ${req.reminderNote || 'Followed up with team'}` : '',
      req.nextFollowUpDate ? `*Next Follow-up:* ${req.nextFollowUpDate} ${req.nextFollowUpTime || ''}` : '',
      `━━━━━━━━━━━━━━━━━━━━━━━━`,
      `_Nettoyage Station • Operations Management_`
    ].filter(Boolean);

    return lines.join('\n');
  };

  const handleShareWhatsApp = (req: OperationalRequest) => {
    const text = generateWhatsAppMessage(req);
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
  };

  const handleCopyWhatsApp = (req: OperationalRequest) => {
    const text = generateWhatsAppMessage(req);
    navigator.clipboard.writeText(text);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  // PDF Generation for Individual Request
  const handleDownloadSinglePdf = (req: OperationalRequest) => {
    try {
      const doc = generateOperationalRequestPDF(req);
      doc.save(`${req.requestId}_Request_Slip.pdf`);
    } catch (err) {
      console.error('PDF generation error:', err);
      alert('Could not generate PDF. Please try again.');
    }
  };

  const handlePreviewSinglePdf = (req: OperationalRequest) => {
    try {
      const doc = generateOperationalRequestPDF(req);
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      setPdfPreviewUrl(url);
      setPdfPreviewTitle(`${req.requestId} - ${req.title}`);
      setShowPdfPreviewModal(true);
    } catch (err) {
      console.error('PDF preview error:', err);
    }
  };

  // PDF Summary Export
  const handleExportSummaryPdf = () => {
    try {
      const doc = generateRequestSummaryReportPDF(filteredRequests, quickFilter);
      doc.save(`Operational_Requests_Summary_${getSystemToday()}.pdf`);
    } catch (err) {
      console.error('Summary PDF error:', err);
      alert('Could not export PDF summary.');
    }
  };

  // Excel Export
  const handleExportExcel = () => {
    try {
      const rows = filteredRequests.map(r => ({
        'Request ID': r.requestId,
        'Date': r.requestDate,
        'Requestor': r.requestorName,
        'Requestor Dept': r.requestorDepartment,
        'Type': r.requestType,
        'Title': r.title,
        'Location': r.location,
        'Priority': r.priority,
        'Assigned Dept': r.assignedDepartment,
        'Status': r.status,
        'Item / Work': r.itemOrWork,
        'Quantity': r.quantity,
        'Unit': r.unit,
        'Est. Cost (MYR)': r.estimatedCost || '',
        'Required By': r.requiredByDate || '',
        'Follow-ups Count': (r.followUps || []).length,
        'Latest Follow-up Date': r.latestFollowUpDate || '',
        'Next Follow-up Date': r.nextFollowUpDate || '',
        'Reminder Note': r.reminderNote || '',
        'Completed Date': r.completedDate || '',
        'Completed By': r.completedBy || ''
      }));

      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Operational Requests');
      XLSX.writeFile(wb, `Operational_Requests_${getSystemToday()}.xlsx`);
    } catch (err) {
      console.error('Excel export error:', err);
      alert('Failed to export Excel.');
    }
  };

  // Check Follow-up Status
  const isFollowUpDueToday = (req: OperationalRequest): boolean => {
    if (req.status === 'COMPLETED' || req.status === 'CANCELLED' || req.status === 'REJECTED') return false;
    const today = getSystemToday();
    return Boolean(req.nextFollowUpDate && req.nextFollowUpDate <= today);
  };

  const isOverdue = (req: OperationalRequest): boolean => {
    if (req.status === 'COMPLETED' || req.status === 'CANCELLED' || req.status === 'REJECTED') return false;
    if (req.status === 'OVERDUE') return true;
    const today = getSystemToday();
    return Boolean(req.requiredByDate && req.requiredByDate < today);
  };

  // KPI Calculations
  const stats = useMemo(() => {
    const total = requests.length;
    const pending = requests.filter(r => ['PENDING', 'SUBMITTED', 'DRAFT', 'ACKNOWLEDGED'].includes(r.status)).length;
    const inProgress = requests.filter(r => r.status === 'IN PROGRESS').length;
    const waiting = requests.filter(r => r.status.includes('WAITING')).length;
    const completed = requests.filter(r => r.status === 'COMPLETED').length;
    const overdue = requests.filter(r => isOverdue(r)).length;
    
    // Quick Badges
    const todayStr = getSystemToday();
    const todayRequests = requests.filter(r => r.requestDate === todayStr).length;
    const followUpsDue = requests.filter(r => isFollowUpDueToday(r)).length;
    const highPriority = requests.filter(r => (r.priority === 'HIGH' || r.priority === 'URGENT') && r.status !== 'COMPLETED').length;

    return { total, pending, inProgress, waiting, completed, overdue, todayRequests, followUpsDue, highPriority };
  }, [requests]);

  // Filtering Logic
  const filteredRequests = useMemo(() => {
    const todayStr = getSystemToday();
    return requests.filter(r => {
      // Text Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchId = r.requestId?.toLowerCase().includes(q);
        const matchTitle = r.title?.toLowerCase().includes(q);
        const matchLoc = r.location?.toLowerCase().includes(q);
        const matchItem = r.itemOrWork?.toLowerCase().includes(q);
        const matchReq = r.requestorName?.toLowerCase().includes(q);
        const matchDept = r.assignedDepartment?.toLowerCase().includes(q);
        if (!matchId && !matchTitle && !matchLoc && !matchItem && !matchReq && !matchDept) return false;
      }

      // Dropdown Filters
      if (selectedType !== 'ALL' && r.requestType !== selectedType) return false;
      if (selectedDepartment !== 'ALL' && r.assignedDepartment !== selectedDepartment) return false;
      if (selectedPriority !== 'ALL' && r.priority !== selectedPriority) return false;
      if (selectedStatus !== 'ALL' && r.status !== selectedStatus) return false;

      // Quick Filters
      if (quickFilter === 'TODAY' && r.requestDate !== todayStr) return false;
      if (quickFilter === 'OVERDUE' && !isOverdue(r)) return false;
      if (quickFilter === 'FOLLOWUP_DUE' && !isFollowUpDueToday(r)) return false;
      if (quickFilter === 'HIGH_PRIORITY' && r.priority !== 'HIGH' && r.priority !== 'URGENT') return false;

      return true;
    });
  }, [requests, searchQuery, selectedType, selectedDepartment, selectedPriority, selectedStatus, quickFilter]);

  // Priority Styling Helper
  const getPriorityBadge = (priority: RequestPriority) => {
    switch (priority) {
      case 'URGENT':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 text-rose-700 border border-rose-300 flex items-center gap-1">🚨 URGENT</span>;
      case 'HIGH':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">⚠️ HIGH</span>;
      case 'NORMAL':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">NORMAL</span>;
      case 'LOW':
        return <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">LOW</span>;
      default:
        return null;
    }
  };

  // Status Styling Helper
  const getStatusBadge = (status: OperationalRequestStatus) => {
    switch (status) {
      case 'COMPLETED':
        return <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-emerald-500 text-white flex items-center gap-1 shadow-xs">✓ COMPLETED</span>;
      case 'IN PROGRESS':
        return <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-blue-600 text-white flex items-center gap-1">⚡ IN PROGRESS</span>;
      case 'WAITING FOR APPROVAL':
      case 'WAITING FOR PURCHASE':
      case 'WAITING FOR PART':
      case 'WAITING FOR CONTRACTOR':
        return <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-amber-500 text-white truncate max-w-[150px]">⏳ {status}</span>;
      case 'PENDING':
      case 'SUBMITTED':
        return <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-300">📋 {status}</span>;
      case 'OVERDUE':
        return <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-rose-600 text-white flex items-center gap-1 animate-pulse">⏰ OVERDUE</span>;
      case 'REJECTED':
      case 'CANCELLED':
        return <span className="px-2 py-1 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">✕ {status}</span>;
      default:
        return <span className="px-2 py-1 rounded-full text-[10px] font-medium bg-slate-100 text-slate-700">{status}</span>;
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* 1. Header Banner & Action Bar */}
      <div className="bg-slate-900 text-white p-5 md:p-6 rounded-3xl shadow-xl border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 bg-blue-600 text-white text-[10px] font-black rounded-full uppercase tracking-wider">
              Site Operations Hub
            </span>
            <span className="text-slate-400 text-xs">MKS Instrument Nettoyage Station</span>
          </div>
          <h1 className="text-xl md:text-2xl font-black text-white flex items-center gap-2.5">
            <ClipboardList className="w-7 h-7 text-blue-400 shrink-0" />
            <span>REQUEST MANAGEMENT</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-xl">
            Create, track, follow up, and close operational requests to Facilities, Management, Maintenance, Purchasing & IT.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleOpenCreate}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-black text-xs rounded-xl shadow-lg shadow-blue-600/30 flex items-center gap-2 transition-transform hover:scale-105"
          >
            <Plus className="w-4 h-4" />
            <span>+ NEW REQUEST</span>
          </button>

          <button
            onClick={handleExportSummaryPdf}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl border border-slate-700 flex items-center gap-1.5 transition-colors"
            title="Download PDF Register"
          >
            <FileText className="w-3.5 h-3.5 text-blue-400" />
            <span className="hidden sm:inline">PDF Register</span>
          </button>

          <button
            onClick={handleExportExcel}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl border border-slate-700 flex items-center gap-1.5 transition-colors"
            title="Export Excel"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Excel</span>
          </button>

          <button
            onClick={() => triggerGlobalSyncRefresh()}
            className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 transition-colors"
            title="Refresh database"
          >
            <RefreshCw className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      </div>

      {/* 2. Top Metric KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* TOTAL REQUESTS */}
        <div 
          onClick={() => { setQuickFilter('ALL'); setSelectedStatus('ALL'); }}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            quickFilter === 'ALL' && selectedStatus === 'ALL'
              ? 'bg-slate-900 text-white border-slate-800 shadow-md'
              : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase tracking-wider opacity-70">TOTAL REQUESTS</div>
          <div className="text-2xl font-black mt-1 font-mono">{stats.total}</div>
          <div className="text-[10px] opacity-60 mt-0.5">All logged requests</div>
        </div>

        {/* PENDING */}
        <div 
          onClick={() => { setQuickFilter('ALL'); setSelectedStatus('PENDING'); }}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            selectedStatus === 'PENDING'
              ? 'bg-sky-600 text-white border-sky-700 shadow-md'
              : 'bg-white text-slate-900 border-slate-200 hover:border-sky-300'
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-sky-600">PENDING</div>
          <div className="text-2xl font-black mt-1 font-mono text-sky-700">{stats.pending}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Submitted & awaiting</div>
        </div>

        {/* IN PROGRESS */}
        <div 
          onClick={() => { setQuickFilter('ALL'); setSelectedStatus('IN PROGRESS'); }}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            selectedStatus === 'IN PROGRESS'
              ? 'bg-blue-600 text-white border-blue-700 shadow-md'
              : 'bg-white text-slate-900 border-slate-200 hover:border-blue-300'
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600">IN PROGRESS</div>
          <div className="text-2xl font-black mt-1 font-mono text-blue-700">{stats.inProgress}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Active execution</div>
        </div>

        {/* WAITING */}
        <div 
          onClick={() => { setQuickFilter('ALL'); setSelectedStatus('WAITING FOR PART'); }}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            selectedStatus.includes('WAITING')
              ? 'bg-amber-600 text-white border-amber-700 shadow-md'
              : 'bg-white text-slate-900 border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-600">WAITING</div>
          <div className="text-2xl font-black mt-1 font-mono text-amber-700">{stats.waiting}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Approval / Parts / PO</div>
        </div>

        {/* COMPLETED */}
        <div 
          onClick={() => { setQuickFilter('ALL'); setSelectedStatus('COMPLETED'); }}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            selectedStatus === 'COMPLETED'
              ? 'bg-emerald-600 text-white border-emerald-700 shadow-md'
              : 'bg-white text-slate-900 border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600">COMPLETED</div>
          <div className="text-2xl font-black mt-1 font-mono text-emerald-700">{stats.completed}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Closed & verified</div>
        </div>

        {/* OVERDUE */}
        <div 
          onClick={() => { setQuickFilter('OVERDUE'); setSelectedStatus('ALL'); }}
          className={`p-4 rounded-2xl border transition-all cursor-pointer ${
            quickFilter === 'OVERDUE'
              ? 'bg-rose-600 text-white border-rose-700 shadow-md'
              : 'bg-white text-slate-900 border-slate-200 hover:border-rose-300'
          }`}
        >
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-600">OVERDUE</div>
          <div className={`text-2xl font-black mt-1 font-mono ${stats.overdue > 0 ? 'text-rose-600' : 'text-slate-400'}`}>
            {stats.overdue}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">Past required date</div>
        </div>
      </div>

      {/* 3. Quick Action Insight Filters */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-3 rounded-2xl border border-slate-200">
        <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider mr-1">Quick Views:</span>
        
        <button
          onClick={() => setQuickFilter('ALL')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
            quickFilter === 'ALL' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          All Requests ({stats.total})
        </button>

        <button
          onClick={() => setQuickFilter('TODAY')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            quickFilter === 'TODAY' ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
          }`}
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Today's Requests ({stats.todayRequests})</span>
        </button>

        <button
          onClick={() => setQuickFilter('FOLLOWUP_DUE')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            quickFilter === 'FOLLOWUP_DUE' ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>Follow-up Due ({stats.followUpsDue})</span>
          {stats.followUpsDue > 0 && <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />}
        </button>

        <button
          onClick={() => setQuickFilter('HIGH_PRIORITY')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            quickFilter === 'HIGH_PRIORITY' ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>High / Urgent Priority ({stats.highPriority})</span>
        </button>

        <button
          onClick={() => setQuickFilter('OVERDUE')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
            quickFilter === 'OVERDUE' ? 'bg-rose-700 text-white' : 'bg-rose-50 text-rose-800 hover:bg-rose-100'
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          <span>Overdue Requests ({stats.overdue})</span>
        </button>
      </div>

      {/* 4. Search and Dropdown Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search Box */}
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, title, area, item, requestor..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Department Filter */}
          <div className="md:col-span-2">
            <select
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All Departments</option>
              {REQUEST_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>

          {/* Type Filter */}
          <div className="md:col-span-2">
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All Request Types</option>
              {REQUEST_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          {/* Priority Filter */}
          <div className="md:col-span-2">
            <select
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All Priorities</option>
              {REQUEST_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          {/* Status Filter */}
          <div className="md:col-span-2">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All Statuses</option>
              {ALL_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* 5. Request Records Grid */}
      {loading ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
          <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-700">Loading Operational Requests...</p>
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 space-y-3">
          <ClipboardList className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No Operational Requests Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {searchQuery || selectedType !== 'ALL' || selectedDepartment !== 'ALL'
              ? 'No requests match your current filters. Try resetting the filters.'
              : 'Start by creating your first operational request for Facilities, Maintenance, or Management.'}
          </p>
          <button
            onClick={handleOpenCreate}
            className="px-4 py-2 bg-blue-600 text-white font-bold text-xs rounded-xl shadow-md hover:bg-blue-700"
          >
            + Create New Request
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredRequests.map((req) => {
            const hasFollowUpDue = isFollowUpDueToday(req);
            const reqOverdue = isOverdue(req);
            const followUpCount = (req.followUps || []).length;

            return (
              <div
                key={req.id}
                className={`bg-white rounded-3xl border transition-all flex flex-col justify-between overflow-hidden shadow-xs hover:shadow-md ${
                  reqOverdue
                    ? 'border-rose-300 ring-1 ring-rose-200'
                    : hasFollowUpDue
                    ? 'border-amber-300 ring-1 ring-amber-200'
                    : 'border-slate-200/80 hover:border-blue-400'
                }`}
              >
                {/* Card Header */}
                <div className="p-4 pb-3 border-b border-slate-100">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-mono text-xs font-black text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-200/60">
                      {req.requestId}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {getPriorityBadge(req.priority)}
                      {getStatusBadge(req.status)}
                    </div>
                  </div>

                  <h3 className="font-bold text-sm text-slate-900 line-clamp-1 group-hover:text-blue-600">
                    {req.title}
                  </h3>

                  <div className="flex items-center gap-2 mt-1.5 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1 text-slate-600 font-semibold truncate">
                      <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                      {req.location}
                    </span>
                    <span>•</span>
                    <span className="flex items-center gap-1 text-slate-600 font-semibold truncate">
                      <Building2 className="w-3 h-3 text-indigo-500 shrink-0" />
                      {req.assignedDepartment}
                    </span>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 pt-3 space-y-3 flex-1 text-xs">
                  {/* Item / Work Scope */}
                  <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400 font-semibold uppercase">Item / Work:</span>
                      <span className="font-bold text-slate-800">
                        {req.quantity} {req.unit || 'pcs'}
                      </span>
                    </div>
                    <p className="font-medium text-slate-700 line-clamp-1">
                      {req.itemOrWork || req.title}
                    </p>
                    {req.requiredByDate && (
                      <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-200/60">
                        <span className="text-slate-400 font-semibold">Required By:</span>
                        <span className={`font-mono font-bold ${reqOverdue ? 'text-rose-600' : 'text-slate-700'}`}>
                          {req.requiredByDate}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Follow-up Tracking Section */}
                  <div className={`p-2.5 rounded-xl border space-y-1.5 ${
                    hasFollowUpDue ? 'bg-amber-50/80 border-amber-200' : 'bg-slate-50/60 border-slate-100'
                  }`}>
                    <div className="flex items-center justify-between text-[10px] font-bold">
                      <span className="flex items-center gap-1 text-slate-500 uppercase tracking-wider">
                        <Clock className="w-3 h-3 text-blue-500" />
                        Follow-Up History ({followUpCount})
                      </span>
                      {hasFollowUpDue && (
                        <span className="text-amber-800 font-black px-1.5 py-0.5 bg-amber-200 rounded">
                          DUE TODAY
                        </span>
                      )}
                    </div>

                    {req.latestFollowUpDate ? (
                      <div className="text-[11px] text-slate-600 space-y-0.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-slate-400 font-medium">Latest: {req.latestFollowUpDate}</span>
                          {req.nextFollowUpDate && (
                            <span className="text-[10px] font-semibold text-blue-600">
                              Next: {req.nextFollowUpDate}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-medium text-slate-800 italic line-clamp-1">
                          "{req.reminderNote || 'Follow-up noted.'}"
                        </p>
                      </div>
                    ) : (
                      <p className="text-[10px] text-slate-400 italic">No follow-ups recorded yet</p>
                    )}
                  </div>
                </div>

                {/* Card Action Footer */}
                <div className="p-3 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleOpenFollowUp(req)}
                      className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                      title="Add Follow-up / Reminder"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Follow-up</span>
                    </button>

                    <button
                      onClick={() => handleShareWhatsApp(req)}
                      className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-600 rounded-lg transition-colors"
                      title="Share to WhatsApp"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={() => handlePreviewSinglePdf(req)}
                      className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-lg transition-colors"
                      title="Preview / Print Slip PDF"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    onClick={() => {
                      setActiveRequest(req);
                      setShowDetailModal(true);
                    }}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-black flex items-center gap-1 transition-colors"
                  >
                    <span>Details</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 1: CREATE / EDIT REQUEST                                */}
      {/* ============================================================== */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
                <div>
                  <h3 className="text-lg font-black text-slate-900 flex items-center gap-2">
                    <ClipboardList className="w-5 h-5 text-blue-600" />
                    <span>{activeRequest ? 'EDIT OPERATIONAL REQUEST' : 'CREATE NEW OPERATIONAL REQUEST'}</span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    Log an official requirement to Facilities, Maintenance, Management or Customer.
                  </p>
                </div>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveRequest} className="space-y-4">
                {/* Top Row: Request ID & Request Date */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Request ID (Auto-Generated)
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={formData.requestId || ''}
                      className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Request Date
                    </label>
                    <input
                      type="date"
                      value={formData.requestDate || getSystemToday()}
                      onChange={(e) => setFormData({ ...formData, requestDate: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                    />
                  </div>
                </div>

                {/* Requestor Info */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Requestor Name
                    </label>
                    <input
                      type="text"
                      value={formData.requestorName || BRAND.supervisorName}
                      onChange={(e) => setFormData({ ...formData, requestorName: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Requestor Department
                    </label>
                    <input
                      type="text"
                      value={formData.requestorDepartment || 'Operations / Cleaning'}
                      onChange={(e) => setFormData({ ...formData, requestorDepartment: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                    />
                  </div>
                </div>

                {/* Request Type & Responsible Department */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Request Type *
                    </label>
                    <select
                      value={formData.requestType}
                      onChange={(e) => setFormData({ ...formData, requestType: e.target.value as RequestType })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                    >
                      {REQUEST_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Requested From / Responsible Dept *
                    </label>
                    <select
                      value={formData.assignedDepartment}
                      onChange={(e) => setFormData({ ...formData, assignedDepartment: e.target.value as RequestDepartment })}
                      className="w-full px-3 py-2 bg-blue-50/50 border border-blue-200 rounded-xl text-xs font-bold text-blue-900"
                    >
                      {REQUEST_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                </div>

                {/* Request Title & Priority */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Request Title *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Need new socket at L2 Office"
                      value={formData.title || ''}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Priority *
                    </label>
                    <select
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value as RequestPriority })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                    >
                      {REQUEST_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </div>
                </div>

                {/* Area / Location & Required By Date */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Area / Location *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. L2 Office, Pantry L1, Toilet L3"
                      value={formData.location || ''}
                      onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Required By Date
                    </label>
                    <input
                      type="date"
                      value={formData.requiredByDate || ''}
                      onChange={(e) => setFormData({ ...formData, requiredByDate: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                    />
                  </div>
                </div>

                {/* Item / Work Scope, Quantity, Unit, Estimated Cost */}
                <div className="grid grid-cols-4 gap-2.5">
                  <div className="col-span-2">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Requested Item / Work
                    </label>
                    <input
                      type="text"
                      placeholder="Specific item or work required"
                      value={formData.itemOrWork || ''}
                      onChange={(e) => setFormData({ ...formData, itemOrWork: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Quantity & Unit
                    </label>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        placeholder="Qty"
                        value={formData.quantity || '1'}
                        onChange={(e) => setFormData({ ...formData, quantity: e.target.value })}
                        className="w-14 px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 text-center"
                      />
                      <input
                        type="text"
                        placeholder="Unit"
                        value={formData.unit || 'pcs'}
                        onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                        className="w-full px-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Est. Cost (MYR)
                    </label>
                    <input
                      type="number"
                      placeholder="Optional"
                      value={formData.estimatedCost || ''}
                      onChange={(e) => setFormData({ ...formData, estimatedCost: e.target.value })}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                    />
                  </div>
                </div>

                {/* Description */}
                <div>
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                    Detailed Description / Reason
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Provide full context, urgency details, specifications or current issue..."
                    value={formData.description || ''}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-normal text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Attachment / Photo Upload */}
                <div>
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                    Photo / Attachment (Optional)
                  </label>
                  <div className="flex items-center gap-3">
                    <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5 transition-colors">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{formData.attachmentUrl ? 'Change Photo' : 'Upload / Capture Photo'}</span>
                      <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                    </label>
                    {formData.attachmentUrl && (
                      <div className="flex items-center gap-2">
                        <img
                          src={formData.attachmentUrl}
                          alt="Preview"
                          className="w-9 h-9 object-cover rounded-lg border border-slate-300"
                        />
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, attachmentUrl: '', attachmentName: '' })}
                          className="text-xs text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Remarks */}
                <div>
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                    Remarks / Follow-up Notes
                  </label>
                  <input
                    type="text"
                    placeholder="Additional notes, vendor contact or references"
                    value={formData.remarks || ''}
                    onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                  />
                </div>

                {/* Submit Buttons */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl shadow-md"
                  >
                    Save Operational Request
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ============================================================== */}
      {/* MODAL 2: ADD FOLLOW-UP                                         */}
      {/* ============================================================== */}
      <AnimatePresence>
        {showFollowUpModal && activeRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <span className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                    Follow-Up #{(activeRequest.followUps || []).length + 1}
                  </span>
                  <h3 className="text-base font-black text-slate-900">
                    Log Follow-up & Reminder
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">{activeRequest.requestId} — {activeRequest.title}</p>
                </div>
                <button
                  onClick={() => setShowFollowUpModal(false)}
                  className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveFollowUp} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Follow-up Date
                    </label>
                    <input
                      type="date"
                      value={followUpDate}
                      onChange={(e) => setFollowUpDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Follow-up Time
                    </label>
                    <input
                      type="time"
                      value={followUpTime}
                      onChange={(e) => setFollowUpTime(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                    Follow-up Note / Discussion *
                  </label>
                  <textarea
                    rows={3}
                    required
                    placeholder="e.g. Checked with Facilities duty engineer. Waiting for PO approval / socket installation pending..."
                    value={followUpNote}
                    onChange={(e) => setFollowUpNote(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Next Follow-up Date
                    </label>
                    <input
                      type="date"
                      value={followUpNextDate}
                      onChange={(e) => setFollowUpNextDate(e.target.value)}
                      className="w-full px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-xs font-bold text-blue-900"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                      Next Follow-up Time
                    </label>
                    <input
                      type="time"
                      value={followUpNextTime}
                      onChange={(e) => setFollowUpNextTime(e.target.value)}
                      className="w-full px-3 py-2 bg-blue-50 border border-blue-200 rounded-xl text-xs font-bold text-blue-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                    Update Status (Optional)
                  </label>
                  <select
                    value={followUpNewStatus}
                    onChange={(e) => setFollowUpNewStatus(e.target.value as OperationalRequestStatus)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                  >
                    {ALL_STATUSES.filter(s => s !== 'COMPLETED').map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFollowUpModal(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl shadow-md"
                  >
                    Save Follow-Up Record
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ============================================================== */}
      {/* MODAL 3: REQUEST RECORD DETAIL & HISTORY                       */}
      {/* ============================================================== */}
      <AnimatePresence>
        {showDetailModal && activeRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 max-h-[92vh] overflow-y-auto space-y-5"
            >
              {/* Modal Top Bar */}
              <div className="flex items-start justify-between pb-3 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-xs font-black text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      {activeRequest.requestId}
                    </span>
                    {getPriorityBadge(activeRequest.priority)}
                    {getStatusBadge(activeRequest.status)}
                  </div>
                  <h2 className="text-lg font-black text-slate-900">{activeRequest.title}</h2>
                  <div className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                    <span>{activeRequest.location}</span>
                    <span>•</span>
                    <span>Assigned to: <strong className="text-slate-800">{activeRequest.assignedDepartment}</strong></span>
                  </div>
                </div>

                <button
                  onClick={() => setShowDetailModal(false)}
                  className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Action Ribbon */}
              <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200/80">
                <button
                  onClick={() => handleOpenFollowUp(activeRequest)}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Add Follow-up</span>
                </button>

                <button
                  onClick={() => handleShareWhatsApp(activeRequest)}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </button>

                <button
                  onClick={() => handleCopyWhatsApp(activeRequest)}
                  className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copySuccess ? 'Copied!' : 'Copy Text'}</span>
                </button>

                <button
                  onClick={() => handlePreviewSinglePdf(activeRequest)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 ml-auto"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>PDF Slip</span>
                </button>

                {activeRequest.status !== 'COMPLETED' && (
                  <button
                    onClick={() => handleOpenComplete(activeRequest)}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Close / Complete</span>
                  </button>
                )}
              </div>

              {/* Information Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-3.5 rounded-2xl border border-slate-200/60">
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">Request Date</span>
                  <span className="font-semibold text-slate-800">{activeRequest.requestDate}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">Required By</span>
                  <span className="font-semibold text-slate-800">{activeRequest.requiredByDate || 'Normal'}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">Requested By</span>
                  <span className="font-semibold text-slate-800">{activeRequest.requestorName}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 font-bold uppercase block">Scope / Qty</span>
                  <span className="font-semibold text-slate-800">{activeRequest.quantity} {activeRequest.unit || 'pcs'}</span>
                </div>
              </div>

              {/* Description & Item Scope */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Request Specifications & Scope
                </h4>
                <div className="p-3 bg-white rounded-2xl border border-slate-200 text-xs space-y-2">
                  <p className="font-bold text-slate-900">{activeRequest.itemOrWork}</p>
                  <p className="text-slate-600 whitespace-pre-line">{activeRequest.description}</p>
                  {activeRequest.remarks && (
                    <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-1.5">
                      <strong>Remarks:</strong> {activeRequest.remarks}
                    </p>
                  )}
                </div>
              </div>

              {/* Attachment Preview if any */}
              {activeRequest.attachmentUrl && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Attached Photo / Evidence
                  </h4>
                  <div className="p-2 bg-slate-50 rounded-2xl border border-slate-200 inline-block">
                    <img
                      src={activeRequest.attachmentUrl}
                      alt="Attachment"
                      className="max-h-48 rounded-xl object-contain border border-slate-300"
                    />
                  </div>
                </div>
              )}

              {/* Follow-up History (Complete Timeline) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-blue-600" />
                    <span>Follow-Up & Communications History ({(activeRequest.followUps || []).length})</span>
                  </h4>
                  {activeRequest.nextFollowUpDate && (
                    <span className="text-[11px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-200">
                      Next Due: {activeRequest.nextFollowUpDate} {activeRequest.nextFollowUpTime}
                    </span>
                  )}
                </div>

                {(!activeRequest.followUps || activeRequest.followUps.length === 0) ? (
                  <div className="p-4 text-center bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-500">
                    No follow-ups logged yet. Click "+ Add Follow-up" to record communication.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeRequest.followUps.map((fu, idx) => (
                      <div
                        key={fu.id || idx}
                        className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800">
                            Follow-up #{fu.followUpNumber || idx + 1}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {fu.date} {fu.time || ''} • {fu.recordedBy}
                          </span>
                        </div>
                        <p className="text-slate-700 italic">"{fu.note}"</p>
                        {fu.nextFollowUpDate && (
                          <div className="text-[10px] text-blue-600 font-semibold pt-1">
                            Scheduled Next: {fu.nextFollowUpDate} {fu.nextFollowUpTime || ''}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Completion Section if Completed */}
              {activeRequest.status === 'COMPLETED' && (
                <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-bold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Completed & Verified Operational</span>
                  </div>
                  <p className="text-slate-600">
                    <strong>Closed By:</strong> {activeRequest.completedBy || BRAND.supervisorName} on {activeRequest.completedDate}
                  </p>
                  <p className="text-slate-600">
                    <strong>Resolution Notes:</strong> {activeRequest.completionNotes || 'Work verified on site.'}
                  </p>
                </div>
              )}

              {/* Bottom Actions */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <button
                  onClick={() => setShowDeleteModal(true)}
                  className="px-3 py-1.5 text-rose-600 hover:bg-rose-50 rounded-xl text-xs font-bold flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Request</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setFormData(activeRequest);
                      setShowDetailModal(false);
                      setShowCreateModal(true);
                    }}
                    className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  <button
                    onClick={() => setShowDetailModal(false)}
                    className="px-4 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ============================================================== */}
      {/* MODAL 4: COMPLETE / CLOSE REQUEST (AUTHORIZED ONLY)           */}
      {/* ============================================================== */}
      <AnimatePresence>
        {showCompleteModal && activeRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <div className="p-2 bg-emerald-100 rounded-xl text-emerald-700">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">Close Operational Request</h3>
                    <p className="text-xs text-slate-500 font-mono">{activeRequest.requestId}</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowCompleteModal(false)}
                  className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-slate-600">
                Only authorized supervisors can officially mark this request as <strong>COMPLETED</strong>. Please record verification details below.
              </p>

              <div className="space-y-3">
                <div>
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                    Completion Date
                  </label>
                  <input
                    type="date"
                    value={completeDate}
                    onChange={(e) => setCompleteDate(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                    Closed By (Supervisor / Authorizer)
                  </label>
                  <input
                    type="text"
                    value={completeBy}
                    onChange={(e) => setCompleteBy(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1">
                    Completion Notes / Verification Evidence *
                  </label>
                  <textarea
                    rows={3}
                    placeholder="e.g. Socket installed and tested with vacuum charger. Verified safe and working."
                    value={completeNotes}
                    onChange={(e) => setCompleteNotes(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCompleteModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmComplete}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-md"
                >
                  Confirm & Mark Completed
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ============================================================== */}
      {/* MODAL 5: DELETE CONFIRMATION                                   */}
      {/* ============================================================== */}
      <AnimatePresence>
        {showDeleteModal && activeRequest && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="p-3 bg-rose-100 rounded-2xl text-rose-600">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">Delete Request?</h3>
                  <p className="text-xs text-slate-500 font-mono">{activeRequest.requestId}</p>
                </div>
              </div>

              <p className="text-xs text-slate-600">
                Are you sure you want to delete this operational request? This action cannot be undone.
              </p>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  onClick={() => setShowDeleteModal(false)}
                  className="px-4 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteRequest}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black rounded-xl shadow-md"
                >
                  Delete Record
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ============================================================== */}
      {/* MODAL 6: PDF PREVIEW MODAL                                     */}
      {/* ============================================================== */}
      <AnimatePresence>
        {showPdfPreviewModal && pdfPreviewUrl && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-white rounded-3xl max-w-4xl w-full p-6 shadow-2xl border border-slate-100 h-[90vh] flex flex-col"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-blue-600" />
                  <h3 className="text-base font-black text-slate-900 truncate">{pdfPreviewTitle}</h3>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={pdfPreviewUrl}
                    download="Operational_Request_Slip.pdf"
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </a>
                  <button
                    onClick={() => setShowPdfPreviewModal(false)}
                    className="p-1.5 hover:bg-slate-100 rounded-full text-slate-400"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div className="flex-1 mt-3 bg-slate-100 rounded-2xl overflow-hidden border border-slate-200">
                <iframe
                  src={pdfPreviewUrl}
                  title="PDF Preview"
                  className="w-full h-full border-none"
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
