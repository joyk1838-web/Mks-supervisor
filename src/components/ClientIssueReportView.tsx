import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  Plus,
  Search,
  Filter,
  Download,
  FileSpreadsheet,
  Printer,
  Share2,
  Send,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  Calendar,
  User,
  Building,
  MapPin,
  ChevronRight,
  X,
  Link as LinkIcon,
  Settings,
  Edit2,
  Upload,
  RefreshCw,
  Bell,
  CheckSquare,
  Square,
  ShieldAlert,
  ExternalLink,
  Trash2,
  History,
  RotateCcw
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { subscribeToCollection, toDate, saveDocumentVerified, addDocumentVerified, deleteDocumentVerified } from '../services/db';
import { generateClientIssuePDF } from '../services/pdfService';
import {
  ClientIssueReport,
  ClientIssueCategory,
  ClientIssuePriority,
  ClientIssueStatus,
  ClientIssueReminderFreq,
  ActionRequiredType,
  ClientIssuePhoto,
  ClientIssueTimelineItem,
  SystemConfig,
  ClientIssueSettings
} from '../types';

interface ClientIssueReportViewProps {
  userRole?: string;
  userName?: string;
  config?: SystemConfig | null;
  onNavigateToModule?: (moduleKey: string, id?: string) => void;
}

const DEFAULT_CATEGORIES: ClientIssueCategory[] = [
  'Toilet',
  'Plumbing',
  'Electrical',
  'Air Conditioner',
  'Furniture',
  'Building',
  'Safety Hazard',
  'Cleaning Equipment',
  'Housekeeping',
  'Water Leakage',
  'Others'
];

const DEFAULT_PRIORITIES: ClientIssuePriority[] = ['Low', 'Medium', 'High'];

const DEFAULT_STATUSES: ClientIssueStatus[] = ['Reported', 'Acknowledged', 'Under Review', 'Completed'];

const REMINDER_FREQUENCIES: ClientIssueReminderFreq[] = ['No Reminder', '1 Day', '3 Days', '7 Days', 'Custom'];

const ACTIONS_REQUIRED_LIST: ActionRequiredType[] = [
  'Facilities Inspection Required',
  'Repair Required',
  'Replacement Required',
  'Vendor Support Required',
  'Monitoring Required'
];

export const ClientIssueReportView: React.FC<ClientIssueReportViewProps> = ({
  userRole = 'supervisor',
  userName = 'MD JOY HOSSEN',
  config,
  onNavigateToModule
}) => {
  const [reports, setReports] = useState<ClientIssueReport[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Custom Settings (stored in local state or Firestore)
  const [settings, setSettings] = useState<ClientIssueSettings>({
    categories: DEFAULT_CATEGORIES,
    priorities: DEFAULT_PRIORITIES,
    reminderOptions: REMINDER_FREQUENCIES,
    companyName: 'Nettoyage Station',
    siteName: config?.siteName || 'MKS Instrument',
    supervisorName: userName || 'MD JOY HOSSEN',
    supervisorDesignation: 'Site Operations Supervisor',
    supervisorSignature: config?.signature?.image || '',
    companyLogoUrl: ''
  });

  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedPriority, setSelectedPriority] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');

  // Quick Filter Cards
  const [quickFilter, setQuickFilter] = useState<'All' | 'Open' | 'Today' | 'Completed' | 'PendingFollowUp' | 'HighPriority'>('All');

  // Modals & Active State
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [selectedReport, setSelectedReport] = useState<ClientIssueReport | null>(null);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);

  // Form State for New or Editing Report
  const [formData, setFormData] = useState<{
    reportId: string;
    date: string;
    time: string;
    reportedBy: string;
    company: string;
    site: string;
    area: string;
    category: ClientIssueCategory;
    priority: ClientIssuePriority;
    issueTitle: string;
    issueDescription: string;
    photos: ClientIssuePhoto[];
    driveLink: string;
    reportedToPIC: string;
    reportedToDept: string;
    status: ClientIssueStatus;
    actionsRequired: ActionRequiredType[];
    reminderFrequency: ClientIssueReminderFreq;
    customReminderDays: number;
    facilitiesRemarks: string;
    clientAckName: string;
    clientAckDept: string;
  }>({
    reportId: '',
    date: new Date().toISOString().split('T')[0],
    time: new Date().toTimeString().split(' ')[0].substring(0, 5),
    reportedBy: userName || 'MD JOY HOSSEN',
    company: 'Nettoyage Station',
    site: config?.siteName || 'MKS Instrument',
    area: '',
    category: 'Toilet',
    priority: 'Medium',
    issueTitle: '',
    issueDescription: '',
    photos: [],
    driveLink: 'https://drive.google.com/file/d/1iPHZVe697SusOHyYzxtr5lmNiKFrgz7N/view?usp=drivesdk',
    reportedToPIC: '',
    reportedToDept: 'Facilities Team',
    status: 'Reported',
    actionsRequired: ['Facilities Inspection Required'],
    reminderFrequency: '1 Day',
    customReminderDays: 1,
    facilitiesRemarks: '',
    clientAckName: '',
    clientAckDept: ''
  });

  // Status update remark input inside drawer
  const [statusRemark, setStatusRemark] = useState<string>('');
  const [updatingStatus, setUpdatingStatus] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [subscriptionKey, setSubscriptionKey] = useState<number>(0);

  // History Recovery from auditLogs
  const [showRecoveryModal, setShowRecoveryModal] = useState<boolean>(false);
  const [scanningHistory, setScanningHistory] = useState<boolean>(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [recoverableItems, setRecoverableItems] = useState<Array<{
    recordId: string;
    action: string;
    date: string;
    time: string;
    user: string;
    snapshot: Record<string, any>;
    reason: 'MISSING' | 'LEGACY_BACKUP';
  }>>([]);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);

  const getReportTimestamp = (r: any): number => {
    if (r?.date && typeof r.date === 'string') {
      const normalized = r.date.includes('T')
        ? r.date
        : `${r.date}T${r.time && /^\d{2}:\d{2}/.test(r.time) ? r.time : '00:00'}`;
      const ts = new Date(normalized).getTime();
      if (!isNaN(ts)) return ts;
    }
    if (r?.businessDate) {
      const ts = new Date(String(r.businessDate)).getTime();
      if (!isNaN(ts)) return ts;
    }
    if (r?.createdAt) {
      const d = toDate(r.createdAt);
      if (!isNaN(d.getTime())) return d.getTime();
    }
    if (r?.updatedAt) {
      const d = toDate(r.updatedAt);
      if (!isNaN(d.getTime())) return d.getTime();
    }
    return 0;
  };

  const normalizeReportRecord = (raw: any): ClientIssueReport => {
    const fallbackDate = (() => {
      if (raw?.date && typeof raw.date === 'string') return raw.date.split('T')[0];
      if (raw?.businessDate && typeof raw.businessDate === 'string') return raw.businessDate.split('T')[0];
      if (raw?.createdAt) {
        const d = toDate(raw.createdAt);
        if (!isNaN(d.getTime())) return d.toISOString().split('T')[0];
      }
      return '';
    })();

    return {
      ...raw,
      id: String(raw?.id || ''),
      reportId: raw?.reportId || raw?.issueId || raw?.id || 'LEGACY-CIR',
      date: fallbackDate,
      time: raw?.time || '',
      reportedBy: raw?.reportedBy || raw?.createdBy || 'Supervisor',
      company: raw?.company || 'Nettoyage Station',
      site: raw?.site || config?.siteName || 'MKS Instrument',
      area: raw?.area || raw?.location || 'MKS Site',
      category: raw?.category || 'Others',
      priority: (raw?.priority === 'High' || raw?.priority === 'Medium' || raw?.priority === 'Low')
        ? raw.priority
        : 'Medium',
      status: (raw?.status === 'Reported' || raw?.status === 'Acknowledged' || raw?.status === 'Under Review' || raw?.status === 'Completed')
        ? raw.status
        : 'Reported',
      issueTitle: raw?.issueTitle || raw?.title || 'Client Issue Report',
      issueDescription: raw?.issueDescription || raw?.description || '',
      photos: Array.isArray(raw?.photos) ? raw.photos : [],
      actionsRequired: Array.isArray(raw?.actionsRequired) ? raw.actionsRequired : [],
      timeline: Array.isArray(raw?.timeline) ? raw.timeline : []
    } as ClientIssueReport;
  };

  const handleDeleteReport = async (id: string) => {
    try {
      await deleteDocumentVerified('clientIssueReports', id, {
        module: 'ClientIssue',
        action: 'DELETE',
        user: settings.supervisorName || userName || 'MD JOY HOSSEN',
        details: `Deleted client issue report ${id} (snapshot preserved in auditLogs)`
      });
      if (selectedReport?.id === id) {
        setSelectedReport(null);
      }
      setDeleteConfirmId(null);
      setNoticeBanner('Report removed. A backup snapshot was saved in Audit History.');
    } catch (err: any) {
      console.error('Failed to delete report:', err);
      setLoadError(`Failed to delete report: ${err?.message || 'Please try again.'}`);
    }
  };

  const handleScanAuditHistory = async () => {
    setShowRecoveryModal(true);
    setScanningHistory(true);
    setRecoveryError(null);
    setRecoverableItems([]);

    try {
      const colRef = collection(db, 'auditLogs');
      const q = query(colRef, where('module', 'in', ['ClientIssue', 'clientIssueReports']), limit(500));
      const snap = await getDocs(q);
      const existingIds = new Set(reports.map(r => r.id));
      const existingReportIds = new Set(reports.map(r => r.reportId).filter(Boolean));
      const latestByRecordId = new Map<string, {
        recordId: string;
        action: string;
        date: string;
        time: string;
        user: string;
        snapshot: Record<string, any>;
        reason: 'MISSING' | 'LEGACY_BACKUP';
      }>();

      const sortedLogs = snap.docs
        .map(d => d.data() as any)
        .sort((a, b) => {
          const tA = a?.timestamp ? toDate(a.timestamp).getTime() : new Date(`${a?.date || '1970-01-01'}T${a?.time || '00:00:00'}`).getTime();
          const tB = b?.timestamp ? toDate(b.timestamp).getTime() : new Date(`${b?.date || '1970-01-01'}T${b?.time || '00:00:00'}`).getTime();
          return (isNaN(tB) ? 0 : tB) - (isNaN(tA) ? 0 : tA);
        });

      sortedLogs.forEach(log => {
        const mod = String(log?.module || '').toLowerCase();
        const recId = String(log?.recordId || '');
        const isClientIssueLog =
          mod === 'clientissue' ||
          mod === 'clientissuereports' ||
          recId.startsWith('CLI-') ||
          String(log?.oldValue?.reportId || log?.newValue?.reportId || '').startsWith('CIR-');

        if (!isClientIssueLog || !recId) return;

        // Prefer the richest real snapshot (oldValue for DELETE/UPDATE, newValue for CREATE/UPDATE)
        const candidate =
          log.action === 'DELETE' && log.oldValue && typeof log.oldValue === 'object'
            ? log.oldValue
            : (log.newValue && typeof log.newValue === 'object'
                ? log.newValue
                : (log.oldValue && typeof log.oldValue === 'object' ? log.oldValue : null));

        if (!candidate || (!candidate.issueTitle && !candidate.reportId && !candidate.issueDescription && !candidate.area)) {
          return;
        }

        const isMissing = !existingIds.has(recId) && (!candidate.reportId || !existingReportIds.has(candidate.reportId));
        if (!isMissing) return;

        if (!latestByRecordId.has(recId)) {
          latestByRecordId.set(recId, {
            recordId: recId,
            action: String(log.action || 'BACKUP'),
            date: String(log.date || ''),
            time: String(log.time || ''),
            user: String(log.user || 'Supervisor'),
            snapshot: candidate,
            reason: 'MISSING'
          });
        }
      });

      setRecoverableItems(Array.from(latestByRecordId.values()));
    } catch (err: any) {
      console.error('Failed to scan auditLogs:', err);
      setRecoveryError(err?.message || 'Could not read Audit Logs for recovery.');
    } finally {
      setScanningHistory(false);
    }
  };

  const handleRestoreItem = async (item: {
    recordId: string;
    snapshot: Record<string, any>;
  }) => {
    setRestoringId(item.recordId);
    try {
      await saveDocumentVerified('clientIssueReports', item.recordId, {
        ...item.snapshot,
        id: item.recordId,
        restoredFromAuditAt: new Date().toISOString()
      }, {
        module: 'ClientIssue',
        action: 'RESTORE',
        user: settings.supervisorName || userName || 'MD JOY HOSSEN',
        details: `Restored client issue report ${item.snapshot.reportId || item.recordId} from audit history`
      });
      setRecoverableItems(prev => prev.filter(p => p.recordId !== item.recordId));
      setNoticeBanner(`Restored ${item.snapshot.reportId || item.recordId} successfully.`);
    } catch (err: any) {
      console.error('Failed to restore report:', err);
      setRecoveryError(err?.message || 'Failed to restore report.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleRestoreAllMissing = async () => {
    for (const item of [...recoverableItems]) {
      await handleRestoreItem(item);
    }
  };

  // 1. Subscribe to Firestore Collection
  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    const unsubscribe = subscribeToCollection(
      'clientIssueReports',
      (data: any[]) => {
        const normalized = data.map(normalizeReportRecord);
        const sorted = normalized.sort((a, b) => getReportTimestamp(b) - getReportTimestamp(a));
        setReports(sorted);
        setLoadError(null);
        setLoading(false);
      },
      (error: any) => {
        console.error('Client Issue Reports listener error:', error);
        setLoadError(
          error?.message || 'Unable to load Client Issue Reports from Firestore. Please check your login or connection.'
        );
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [subscriptionKey]);

  // 2. Auto-generate Report ID format: CIR-YYYY-0001 (collision-safe using max existing sequence)
  const generateReportId = () => {
    const currentYear = new Date().getFullYear();
    const prefix = `CIR-${currentYear}-`;
    let maxSeq = 0;
    for (const r of reports || []) {
      const idStr = String(r.reportId || '');
      if (idStr.startsWith(prefix)) {
        const num = parseInt(idStr.slice(prefix.length), 10);
        if (!isNaN(num) && num > maxSeq) maxSeq = num;
      }
    }
    const sequence = String(maxSeq + 1).padStart(4, '0');
    return `${prefix}${sequence}`;
  };

  const handleOpenCreateModal = () => {
    const autoId = generateReportId();
    setFormData({
      reportId: autoId,
      date: new Date().toISOString().split('T')[0],
      time: new Date().toTimeString().split(' ')[0].substring(0, 5),
      reportedBy: settings.supervisorName || userName || 'MD JOY HOSSEN',
      company: settings.companyName || 'Nettoyage Station',
      site: settings.siteName || config?.siteName || 'MKS Instrument',
      area: '',
      category: 'Toilet',
      priority: 'Medium',
      issueTitle: '',
      issueDescription: '',
      photos: [],
      driveLink: 'https://drive.google.com/file/d/1iPHZVe697SusOHyYzxtr5lmNiKFrgz7N/view?usp=drivesdk',
      reportedToPIC: '',
      reportedToDept: 'Facilities Team',
      status: 'Reported',
      actionsRequired: ['Facilities Inspection Required'],
      reminderFrequency: '1 Day',
      customReminderDays: 1,
      facilitiesRemarks: '',
      clientAckName: '',
      clientAckDept: ''
    });
    setShowCreateModal(true);
  };

  // Toggle Actions Required Checkbox
  const toggleActionRequired = (action: ActionRequiredType) => {
    setFormData(prev => {
      const exists = prev.actionsRequired.includes(action);
      if (exists) {
        return { ...prev, actionsRequired: prev.actionsRequired.filter(a => a !== action) };
      } else {
        return { ...prev, actionsRequired: [...prev.actionsRequired, action] };
      }
    });
  };

  // 4. Submit New Report
  const handleSubmitNewReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!formData.area || !formData.area.trim() || !formData.issueTitle || !formData.issueTitle.trim() || !formData.issueDescription || !formData.issueDescription.trim()) {
      alert('Please complete the Area, Issue Title, and Description fields.');
      return;
    }

    setIsSubmitting(true);
    const nowIso = new Date().toISOString();
    const initialTimeline: ClientIssueTimelineItem = {
      id: `time_${Date.now()}`,
      date: formData.date || new Date().toISOString().split('T')[0],
      time: formData.time || new Date().toTimeString().split(' ')[0].substring(0, 5),
      updatedBy: formData.reportedBy || settings.supervisorName || userName || 'MD JOY HOSSEN',
      statusTo: formData.status || 'Reported',
      remarks: 'Issue officially reported to Client Facilities Team.'
    };

    const newReportData: Record<string, any> = {
      reportId: formData.reportId || generateReportId(),
      date: formData.date || new Date().toISOString().split('T')[0],
      time: formData.time || new Date().toTimeString().split(' ')[0].substring(0, 5),
      reportedBy: formData.reportedBy || settings.supervisorName || userName || 'MD JOY HOSSEN',
      company: formData.company || 'Nettoyage Station',
      site: formData.site || settings.siteName || config?.siteName || 'MKS Instrument',
      area: (formData.area || '').trim(),
      category: formData.category || 'Toilet',
      priority: formData.priority || 'Medium',
      issueTitle: (formData.issueTitle || '').trim(),
      issueDescription: (formData.issueDescription || '').trim(),
      photos: formData.photos || [],
      driveLink: (formData.driveLink || '').trim(),
      reportedToPIC: (formData.reportedToPIC || '').trim(),
      reportedToDept: (formData.reportedToDept || '').trim(),
      status: formData.status || 'Reported',
      actionsRequired: formData.actionsRequired || [],
      reminderFrequency: formData.reminderFrequency || '1 Day',
      customReminderDays: formData.customReminderDays || 1,
      facilitiesRemarks: formData.facilitiesRemarks || '',
      supervisorName: settings.supervisorName || formData.reportedBy || userName || 'MD JOY HOSSEN',
      supervisorSignature: settings.supervisorSignature || '',
      clientAckName: (formData.clientAckName || '').trim(),
      clientAckDept: (formData.clientAckDept || '').trim(),
      timeline: [initialTimeline],
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: userName || 'MD JOY HOSSEN'
    };

    try {
      await addDocumentVerified('clientIssueReports', newReportData, {
        module: 'ClientIssue',
        action: 'CREATE',
        user: settings.supervisorName || userName || 'MD JOY HOSSEN',
        details: `Reported issue ${newReportData.reportId}: ${newReportData.issueTitle} (${newReportData.area})`
      });
      setShowCreateModal(false);
      setNoticeBanner(`Client Issue Report ${newReportData.reportId} verified and saved!`);
    } catch (err: any) {
      console.error('Failed to create client issue report:', err);
      setLoadError(`Failed to save report: ${err?.message || 'Please check network or database configuration.'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // 5. Update Status
  const handleUpdateReportStatus = async (newStatus: ClientIssueStatus) => {
    if (!selectedReport) return;
    setUpdatingStatus(true);
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const timeStr = now.toTimeString().split(' ')[0].substring(0, 5);

    const newTimelineItem: ClientIssueTimelineItem = {
      id: `time_${Date.now()}`,
      date: todayStr,
      time: timeStr,
      updatedBy: userName || 'Supervisor',
      statusFrom: selectedReport.status,
      statusTo: newStatus,
      remarks: statusRemark.trim() || `Status updated to ${newStatus}`
    };

    const updatedTimeline = [...(selectedReport.timeline || []), newTimelineItem];

    try {
      await saveDocumentVerified('clientIssueReports', selectedReport.id, {
        status: newStatus,
        timeline: updatedTimeline,
        updatedAt: now.toISOString()
      }, {
        module: 'ClientIssue',
        action: 'STATUS_CHANGE',
        user: userName || 'Supervisor',
        details: `Updated ${selectedReport.reportId} status to ${newStatus}`
      });

      setSelectedReport({
        ...selectedReport,
        status: newStatus,
        timeline: updatedTimeline,
        updatedAt: now.toISOString()
      });
      setStatusRemark('');
      setNoticeBanner(`Updated ${selectedReport.reportId} status to ${newStatus}.`);
    } catch (err: any) {
      console.error('Failed to update report status:', err);
      setLoadError(`Failed to update status: ${err?.message || 'Please try again.'}`);
    } finally {
      setUpdatingStatus(false);
    }
  };

  // 6. Reminder / Follow-up Logic
  const isPendingFollowUp = (report: ClientIssueReport): boolean => {
    if (report.status === 'Completed') return false;
    if (report.reminderFrequency === 'No Reminder') return false;

    let days = 1;
    if (report.reminderFrequency === '3 Days') days = 3;
    if (report.reminderFrequency === '7 Days') days = 7;
    if (report.reminderFrequency === 'Custom') days = report.customReminderDays || 1;

    const reportDate = new Date(`${report.date}T${report.time || '00:00'}`).getTime();
    const dueDate = reportDate + days * 86400000;
    return Date.now() >= dueDate;
  };

  // KPI Calculations
  const todayStr = new Date().toISOString().split('T')[0];
  const openReportsCount = reports.filter(r => r.status !== 'Completed').length;
  const todayReportsCount = reports.filter(r => r.date === todayStr).length;
  const completedReportsCount = reports.filter(r => r.status === 'Completed').length;
  const pendingFollowUpCount = reports.filter(r => isPendingFollowUp(r)).length;
  const highPriorityCount = reports.filter(r => r.priority === 'High' && r.status !== 'Completed').length;

  // Filter Logic
  const filteredReports = reports.filter(r => {
    // Quick Filter Tabs
    if (quickFilter === 'Open' && r.status === 'Completed') return false;
    if (quickFilter === 'Today' && r.date !== todayStr) return false;
    if (quickFilter === 'Completed' && r.status !== 'Completed') return false;
    if (quickFilter === 'PendingFollowUp' && !isPendingFollowUp(r)) return false;
    if (quickFilter === 'HighPriority' && (r.priority !== 'High' || r.status === 'Completed')) return false;

    // Search input
    const query = searchTerm.toLowerCase();
    const matchSearch =
      !searchTerm ||
      r.reportId?.toLowerCase().includes(query) ||
      r.issueTitle?.toLowerCase().includes(query) ||
      r.area?.toLowerCase().includes(query) ||
      r.reportedBy?.toLowerCase().includes(query) ||
      r.category?.toLowerCase().includes(query) ||
      r.status?.toLowerCase().includes(query) ||
      r.priority?.toLowerCase().includes(query);

    const matchCat = selectedCategory === 'All' || r.category === selectedCategory;
    const matchPrio = selectedPriority === 'All' || r.priority === selectedPriority;
    const matchStat = selectedStatus === 'All' || r.status === selectedStatus;

    return matchSearch && matchCat && matchPrio && matchStat;
  });

  // Export Excel
  const handleExportExcel = () => {
    const exportRows = filteredReports.map(r => ({
      'Report ID': r.reportId,
      'Date': r.date,
      'Time': r.time,
      'Company': r.company,
      'Site': r.site,
      'Area / Location': r.area,
      'Category': r.category,
      'Priority': r.priority,
      'Status': r.status,
      'Issue Title': r.issueTitle,
      'Issue Description': r.issueDescription,
      'Reported By': r.reportedBy,
      'Reported To PIC': r.reportedToPIC || 'Facilities Team',
      'Actions Required': (r.actionsRequired || []).join(', '),
      'Google Drive Link': r.driveLink || '-'
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Client Issues');
    XLSX.writeFile(workbook, `Client_Issue_Reports_MKS_${todayStr}.xlsx`);
  };

  // WhatsApp Share
  const handleShareWhatsApp = (report: ClientIssueReport) => {
    const text = `📋 *NETTOYAGE STATION - CLIENT ISSUE REPORT* 📋
    
*Report ID:* ${report.reportId}
*Date / Time:* ${report.date} ${report.time}
*Location / Area:* ${report.area}
*Category:* ${report.category}
*Priority:* ${report.priority}
*Status:* ${report.status}

*Issue Title:* ${report.issueTitle}
*Description:* ${report.issueDescription}

*Reported By:* ${report.reportedBy} (${report.company})
*Reported To:* ${report.reportedToPIC || 'Facilities Team'}

${report.driveLink ? `🔗 *Photos Folder:* ${report.driveLink}` : ''}

_This issue was officially reported to the Facilities Team for necessary action._`;

    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  // Email Share
  const handleShareEmail = (report: ClientIssueReport) => {
    const subject = encodeURIComponent(`[CLIENT ISSUE REPORT] ${report.reportId} - ${report.issueTitle}`);
    const body = encodeURIComponent(`NETTOYAGE STATION - CLIENT ISSUE REPORT

Report ID: ${report.reportId}
Date & Time: ${report.date} ${report.time}
Site / Area: ${report.area}
Category: ${report.category}
Priority: ${report.priority}
Status: ${report.status}

Issue Title: ${report.issueTitle}
Description: ${report.issueDescription}

Reported By: ${report.reportedBy} (${report.company})
Reported To: ${report.reportedToPIC || 'Facilities Team'}

Actions Required:
${(report.actionsRequired || []).map(a => `- ${a}`).join('\n')}

Note: This report is an official notification to the Client / Facilities Team for necessary action.`);

    window.open(`mailto:?subject=${subject}&body=${body}`, '_blank');
  };

  // Print Window
  const handlePrint = (report: ClientIssueReport) => {
    generateClientIssuePDF(report, config);
  };

  const getPriorityColor = (prio: ClientIssuePriority) => {
    switch (prio) {
      case 'High':
        return 'bg-red-100 text-red-800 border-red-300 font-bold';
      case 'Medium':
        return 'bg-amber-100 text-amber-800 border-amber-300 font-semibold';
      case 'Low':
      default:
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    }
  };

  const getStatusColor = (stat: ClientIssueStatus) => {
    switch (stat) {
      case 'Completed':
        return 'bg-emerald-600 text-white';
      case 'Under Review':
        return 'bg-blue-600 text-white';
      case 'Acknowledged':
        return 'bg-purple-600 text-white';
      case 'Reported':
      default:
        return 'bg-amber-600 text-white';
    }
  };

  return (
    <div className="pb-16 text-slate-800 space-y-4">
      {/* Top Header */}
      <div className="bg-slate-900 text-white p-4 rounded-2xl shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center font-bold text-lg shadow-lg shrink-0">
              <FileText className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black tracking-wide leading-tight">CLIENT ISSUE REPORT</h1>
              <p className="text-xs text-slate-300">Nettoyage Station • Official Client Notification</p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleScanAuditHistory}
              className="flex items-center space-x-1.5 px-3 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-amber-100 text-xs font-bold transition-all"
              title="Recover Deleted / Audit History"
            >
              <History className="w-4 h-4" />
              <span className="hidden sm:inline">Recover History</span>
            </button>

            <button
              onClick={() => setShowSettingsModal(true)}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-all"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              id="btn-create-client-issue"
              onClick={handleOpenCreateModal}
              className="flex items-center space-x-1.5 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white text-xs font-bold px-3.5 py-2.5 rounded-xl shadow-md transition-all"
            >
              <Plus className="w-4 h-4" />
              <span>Report Issue</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto p-4 space-y-4">
        {noticeBanner && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2">
            <span>{noticeBanner}</span>
            <button onClick={() => setNoticeBanner(null)} className="text-emerald-700 hover:text-emerald-900">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loadError && (
          <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl px-4 py-3 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span className="font-semibold">{loadError}</span>
            </div>
            <button
              onClick={() => setSubscriptionKey(k => k + 1)}
              className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold shrink-0"
            >
              Retry
            </button>
          </div>
        )}
        {/* KPI Dashboard Widgets */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <button
            onClick={() => setQuickFilter(quickFilter === 'Open' ? 'All' : 'Open')}
            className={`p-3.5 rounded-2xl border text-left transition-all shadow-sm ${
              quickFilter === 'Open' ? 'bg-amber-600 text-white border-amber-700 ring-2 ring-amber-300' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className={`text-[10px] font-bold uppercase ${quickFilter === 'Open' ? 'text-white/80' : 'text-slate-400'}`}>
                Open Reports
              </span>
              <Clock className={`w-4 h-4 ${quickFilter === 'Open' ? 'text-white' : 'text-amber-500'}`} />
            </div>
            <p className="text-xl font-black">{openReportsCount}</p>
          </button>

          <button
            onClick={() => setQuickFilter(quickFilter === 'Today' ? 'All' : 'Today')}
            className={`p-3.5 rounded-2xl border text-left transition-all shadow-sm ${
              quickFilter === 'Today' ? 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-300' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className={`text-[10px] font-bold uppercase ${quickFilter === 'Today' ? 'text-white/80' : 'text-slate-400'}`}>
                Today's Reports
              </span>
              <Calendar className={`w-4 h-4 ${quickFilter === 'Today' ? 'text-white' : 'text-blue-500'}`} />
            </div>
            <p className="text-xl font-black">{todayReportsCount}</p>
          </button>

          <button
            onClick={() => setQuickFilter(quickFilter === 'Completed' ? 'All' : 'Completed')}
            className={`p-3.5 rounded-2xl border text-left transition-all shadow-sm ${
              quickFilter === 'Completed' ? 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-300' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className={`text-[10px] font-bold uppercase ${quickFilter === 'Completed' ? 'text-white/80' : 'text-slate-400'}`}>
                Completed
              </span>
              <CheckCircle2 className={`w-4 h-4 ${quickFilter === 'Completed' ? 'text-white' : 'text-emerald-500'}`} />
            </div>
            <p className="text-xl font-black">{completedReportsCount}</p>
          </button>

          <button
            onClick={() => setQuickFilter(quickFilter === 'PendingFollowUp' ? 'All' : 'PendingFollowUp')}
            className={`p-3.5 rounded-2xl border text-left transition-all shadow-sm ${
              quickFilter === 'PendingFollowUp' ? 'bg-purple-600 text-white border-purple-700 ring-2 ring-purple-300' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className={`text-[10px] font-bold uppercase ${quickFilter === 'PendingFollowUp' ? 'text-white/80' : 'text-slate-400'}`}>
                Pending Follow-up
              </span>
              <Bell className={`w-4 h-4 ${quickFilter === 'PendingFollowUp' ? 'text-white' : 'text-purple-500'}`} />
            </div>
            <p className="text-xl font-black">{pendingFollowUpCount}</p>
          </button>

          <button
            onClick={() => setQuickFilter(quickFilter === 'HighPriority' ? 'All' : 'HighPriority')}
            className={`p-3.5 rounded-2xl border text-left transition-all shadow-sm col-span-2 sm:col-span-1 ${
              quickFilter === 'HighPriority' ? 'bg-red-600 text-white border-red-700 ring-2 ring-red-300' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between mb-1">
              <span className={`text-[10px] font-bold uppercase ${quickFilter === 'HighPriority' ? 'text-white/80' : 'text-slate-400'}`}>
                High Priority
              </span>
              <AlertTriangle className={`w-4 h-4 ${quickFilter === 'HighPriority' ? 'text-white' : 'text-red-500'}`} />
            </div>
            <p className="text-xl font-black">{highPriorityCount}</p>
          </button>
        </div>

        {/* Search Bar & Filters */}
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
            <input
              type="text"
              placeholder="Search Report ID, Area, Issue Title, Category, Priority, Status..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-100 border border-slate-200 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all outline-none"
            />
            {searchTerm && (
              <button onClick={() => setSearchTerm('')} className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Category</label>
              <select
                value={selectedCategory}
                onChange={e => setSelectedCategory(e.target.value)}
                className="w-full p-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium"
              >
                <option value="All">All Categories</option>
                {settings.categories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Priority</label>
              <select
                value={selectedPriority}
                onChange={e => setSelectedPriority(e.target.value)}
                className="w-full p-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium"
              >
                <option value="All">All Priorities</option>
                {settings.priorities.map(prio => (
                  <option key={prio} value={prio}>
                    {prio}
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block text-[10px] font-bold text-slate-400 uppercase mb-1">Status</label>
              <select
                value={selectedStatus}
                onChange={e => setSelectedStatus(e.target.value)}
                className="w-full p-2 bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium"
              >
                <option value="All">All Statuses</option>
                {DEFAULT_STATUSES.map(stat => (
                  <option key={stat} value={stat}>
                    {stat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Export Action Toolbar */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
            <div className="flex items-center space-x-2">
              <span className="text-slate-500 font-semibold">Showing {filteredReports.length} reports</span>
              {quickFilter !== 'All' && (
                <button
                  onClick={() => setQuickFilter('All')}
                  className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-bold text-[10px]"
                >
                  Clear Filter: {quickFilter}
                </button>
              )}
            </div>

            <button
              id="btn-export-client-issues-excel"
              onClick={handleExportExcel}
              className="flex items-center space-x-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold px-3 py-1.5 rounded-lg border border-emerald-200 transition-all"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        {/* Report List */}
        {loading ? (
          <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 shadow-sm">
            <RefreshCw className="w-8 h-8 text-slate-400 animate-spin mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-500">Loading Client Issue Reports...</p>
          </div>
        ) : filteredReports.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <CheckCircle2 className="w-12 h-12 text-blue-500 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-800 mb-1">No Client Issues Found</h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto mb-4">
              There are no reports matching your search parameters or filter options.
            </p>
            <button
              onClick={handleOpenCreateModal}
              className="bg-blue-600 text-white font-bold text-xs px-4 py-2.5 rounded-xl hover:bg-blue-700 transition-all shadow"
            >
              + Report New Client Issue
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredReports.map(report => {
              const pendingRem = isPendingFollowUp(report);
              return (
                <motion.div
                  key={report.id}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`bg-white rounded-2xl border transition-all p-4 shadow-sm hover:shadow-md cursor-pointer ${
                    pendingRem
                      ? 'border-purple-300 ring-1 ring-purple-200 bg-purple-50/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                  onClick={() => setSelectedReport(report)}
                >
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono text-xs font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                        {report.reportId || report.id}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${getPriorityColor(report.priority)}`}>
                        {String(report.priority || 'Medium').toUpperCase()}
                      </span>
                      {(report as any).isArchived && (
                        <span className="bg-slate-200 text-slate-700 text-[10px] font-bold px-2 py-0.5 rounded-md">
                          ARCHIVED
                        </span>
                      )}
                      {pendingRem && (
                        <span className="bg-purple-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center space-x-1 animate-pulse">
                          <Bell className="w-3 h-3" />
                          <span>FOLLOW-UP DUE</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center space-x-2">
                      <span className={`text-[10px] font-black px-2.5 py-1 rounded-full ${getStatusColor(report.status)}`}>
                        {String(report.status || 'Reported').toUpperCase()}
                      </span>
                      <button
                        title="Delete Report"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirmId(report.id);
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 mb-1 leading-snug line-clamp-1">
                    {report.issueTitle}
                  </h3>

                  <p className="text-xs text-slate-600 mb-3 line-clamp-2 leading-relaxed">
                    {report.issueDescription}
                  </p>

                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                    <div className="flex items-center space-x-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{report.area || 'MKS Site'}</span>
                    </div>

                    <div className="flex items-center space-x-1.5 justify-end">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>{report.date}</span>
                    </div>

                    <div className="flex items-center space-x-1.5">
                      <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">By: {report.reportedBy}</span>
                    </div>

                    <div className="flex items-center space-x-1.5 justify-end text-blue-700 font-semibold">
                      <Building className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span className="truncate">To: {report.reportedToPIC || 'Facilities Team'}</span>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* CREATE NEW REPORT MODAL */}
      <AnimatePresence>
        {showCreateModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, y: 50 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 50 }}
              className="bg-white w-full max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              {/* Modal Header */}
              <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">New Client Issue Report</h2>
                  <p className="text-xs text-slate-400">Nettoyage Station • Official Notification to Facilities</p>
                </div>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal Form */}
              <form onSubmit={handleSubmitNewReport} className="p-4 overflow-y-auto space-y-4 flex-1 text-xs">
                {/* Auto Report ID, Date & Time */}
                <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase">Report ID (Auto)</label>
                    <input
                      type="text"
                      readOnly
                      value={formData.reportId}
                      className="w-full p-2 bg-slate-200 text-slate-800 font-mono font-bold rounded-lg mt-1"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase">Date (Auto)</label>
                    <input
                      type="date"
                      value={formData.date}
                      onChange={e => setFormData({ ...formData, date: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded-lg mt-1 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase">Time (Auto)</label>
                    <input
                      type="time"
                      value={formData.time}
                      onChange={e => setFormData({ ...formData, time: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded-lg mt-1 font-semibold"
                    />
                  </div>
                </div>

                {/* Reporter & Company & Area */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reported By</label>
                    <input
                      type="text"
                      value={formData.reportedBy}
                      onChange={e => setFormData({ ...formData, reportedBy: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Company</label>
                    <input
                      type="text"
                      value={formData.company}
                      onChange={e => setFormData({ ...formData, company: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Area / Location *</label>
                    <input
                      type="text"
                      placeholder="e.g. Washroom A Level 2 / Cleanroom Corridor"
                      value={formData.area}
                      onChange={e => setFormData({ ...formData, area: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                    />
                  </div>
                </div>

                {/* Category & Priority */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Issue Category</label>
                    <select
                      value={formData.category}
                      onChange={e => setFormData({ ...formData, category: e.target.value as ClientIssueCategory })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-medium"
                    >
                      {settings.categories.map(cat => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Priority</label>
                    <select
                      value={formData.priority}
                      onChange={e => setFormData({ ...formData, priority: e.target.value as ClientIssuePriority })}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900"
                    >
                      {settings.priorities.map(prio => (
                        <option key={prio} value={prio}>
                          {prio}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Issue Title */}
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    Issue Title *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Broken Flush Valve / Water Leakage behind Sink"
                    value={formData.issueTitle}
                    onChange={e => setFormData({ ...formData, issueTitle: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold text-slate-900"
                  />
                </div>

                {/* Issue Description */}
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    Full Issue Description *
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Provide precise details of the observed issue so the Facilities Team can address it..."
                    value={formData.issueDescription}
                    onChange={e => setFormData({ ...formData, issueDescription: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-normal leading-relaxed"
                  />
                </div>

                {/* Optional Google Drive Link */}
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    Google Drive Folder / Link (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="https://drive.google.com/drive/folders/..."
                    value={formData.driveLink}
                    onChange={e => setFormData({ ...formData, driveLink: e.target.value })}
                    className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs font-mono text-blue-600"
                  />
                </div>

                {/* Reported To Facilities Team */}
                <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reported To PIC (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. Mr. Tan / Facilities Dept"
                      value={formData.reportedToPIC}
                      onChange={e => setFormData({ ...formData, reportedToPIC: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Target Department</label>
                    <input
                      type="text"
                      value={formData.reportedToDept}
                      onChange={e => setFormData({ ...formData, reportedToDept: e.target.value })}
                      className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
                    />
                  </div>
                </div>

                {/* Actions Required Checkboxes */}
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-2">
                    Action Required by Facilities Team
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {ACTIONS_REQUIRED_LIST.map(act => {
                      const checked = formData.actionsRequired.includes(act);
                      return (
                        <button
                          key={act}
                          type="button"
                          onClick={() => toggleActionRequired(act)}
                          className={`flex items-center space-x-2 p-2 rounded-xl border text-left transition-all ${
                            checked ? 'bg-blue-50 border-blue-400 text-blue-900 font-bold' : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          {checked ? <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" /> : <Square className="w-4 h-4 text-slate-400 shrink-0" />}
                          <span className="text-xs">{act}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Follow-up Reminder */}
                <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reminder Frequency</label>
                    <select
                      value={formData.reminderFrequency}
                      onChange={e => setFormData({ ...formData, reminderFrequency: e.target.value as ClientIssueReminderFreq })}
                      className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs font-medium"
                    >
                      {REMINDER_FREQUENCIES.map(rem => (
                        <option key={rem} value={rem}>
                          {rem}
                        </option>
                      ))}
                    </select>
                  </div>

                  {formData.reminderFrequency === 'Custom' && (
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Custom Days</label>
                      <input
                        type="number"
                        min={1}
                        value={formData.customReminderDays}
                        onChange={e => setFormData({ ...formData, customReminderDays: parseInt(e.target.value) || 1 })}
                        className="w-full p-2 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                      />
                    </div>
                  )}
                </div>

                {/* Modal Actions */}
                <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setShowCreateModal(false)}
                    className="px-4 py-2.5 bg-slate-100 text-slate-600 font-bold rounded-xl text-xs hover:bg-slate-200 disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2.5 bg-blue-600 text-white font-bold rounded-xl text-xs hover:bg-blue-700 shadow-md flex items-center gap-2 disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Submitting Report...</span>
                      </>
                    ) : (
                      <span>Submit Client Issue Report</span>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* REPORT DETAIL & EXPORT DRAWER */}
      <AnimatePresence>
        {selectedReport && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
            >
              {/* Drawer Header */}
              <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-sm font-black bg-blue-600 text-white px-2.5 py-0.5 rounded">
                      {selectedReport.reportId}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${getStatusColor(selectedReport.status)}`}>
                      {String(selectedReport.status || 'Reported').toUpperCase()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1">Date: {selectedReport.date} {selectedReport.time}</p>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => handlePrint(selectedReport)}
                    className="flex items-center space-x-1 bg-white/10 hover:bg-white/20 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>

                  <button
                    onClick={() => setDeleteConfirmId(selectedReport.id)}
                    className="flex items-center space-x-1 bg-red-600/80 hover:bg-red-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
                    title="Delete Report"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>

                  <button
                    onClick={() => setSelectedReport(null)}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Drawer Content */}
              <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
                {/* Status Update Control */}
                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200 space-y-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase">Update Report Status</label>
                  <div className="flex flex-wrap gap-1.5">
                    {DEFAULT_STATUSES.map(stat => (
                      <button
                        key={stat}
                        disabled={updatingStatus}
                        onClick={() => handleUpdateReportStatus(stat)}
                        className={`px-3 py-1.5 rounded-xl font-bold text-xs transition-all ${
                          selectedReport.status === stat
                            ? 'bg-blue-600 text-white ring-2 ring-blue-300 shadow'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {stat}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center space-x-2 pt-2">
                    <input
                      type="text"
                      placeholder="Add status update remark / comment..."
                      value={statusRemark}
                      onChange={e => setStatusRemark(e.target.value)}
                      className="flex-1 p-2 bg-white border border-slate-300 rounded-xl text-xs"
                    />
                  </div>
                </div>

                {/* Quick Share Buttons */}
                <div className="flex items-center space-x-2 pt-1">
                  <button
                    onClick={() => handleShareWhatsApp(selectedReport)}
                    className="flex-1 bg-emerald-600 text-white font-bold py-2 px-3 rounded-xl flex items-center justify-center space-x-1.5 hover:bg-emerald-700 shadow-sm"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share WhatsApp</span>
                  </button>

                  <button
                    onClick={() => handleShareEmail(selectedReport)}
                    className="flex-1 bg-slate-800 text-white font-bold py-2 px-3 rounded-xl flex items-center justify-center space-x-1.5 hover:bg-slate-900 shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Share Email</span>
                  </button>

                  <button
                    onClick={() => handlePrint(selectedReport)}
                    className="bg-blue-50 text-blue-700 border border-blue-200 font-bold py-2 px-3 rounded-xl flex items-center space-x-1 hover:bg-blue-100"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                </div>

                {/* Report Info Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Reported By</span>
                    <span className="font-bold text-slate-800">{selectedReport.reportedBy}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Company</span>
                    <span className="font-semibold text-slate-700">{selectedReport.company}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Location / Area</span>
                    <span className="font-semibold text-slate-700">{selectedReport.area}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Category</span>
                    <span className="font-semibold text-slate-700">{selectedReport.category}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Priority</span>
                    <span className={`inline-block text-[10px] px-2 py-0.5 rounded font-bold ${getPriorityColor(selectedReport.priority)}`}>
                      {selectedReport.priority}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Reported To</span>
                    <span className="font-semibold text-slate-700">{selectedReport.reportedToPIC || 'Facilities Team'}</span>
                  </div>
                </div>

                {/* Issue Details */}
                <div>
                  <h4 className="font-bold text-slate-900 text-sm mb-1">{selectedReport.issueTitle}</h4>
                  <p className="text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200 whitespace-pre-wrap">
                    {selectedReport.issueDescription}
                  </p>
                </div>

                {/* Actions Required */}
                {selectedReport.actionsRequired && selectedReport.actionsRequired.length > 0 && (
                  <div>
                    <h5 className="font-bold text-slate-700 mb-1">Actions Required by Facilities:</h5>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedReport.actionsRequired.map(act => (
                        <span key={act} className="bg-blue-50 text-blue-800 border border-blue-200 font-bold text-[10px] px-2.5 py-1 rounded-lg">
                          ✓ {act}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* External Documentation Link */}
                {selectedReport.driveLink && (
                  <div className="space-y-1.5">
                    <h5 className="font-bold text-slate-700 text-xs">External Reference Link:</h5>
                    <a
                      href={selectedReport.driveLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center space-x-1.5 bg-blue-50 text-blue-700 font-bold px-3 py-2 rounded-xl border border-blue-200 hover:bg-blue-100 transition-all text-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open External Facilities Drive Folder</span>
                    </a>
                  </div>
                )}

                {/* Timeline & Audit Log */}
                <div>
                  <h5 className="font-bold text-slate-700 mb-2">Report Timeline & Audit Trail</h5>
                  <div className="space-y-2 border-l-2 border-slate-200 pl-3">
                    {(selectedReport.timeline || []).map(t => (
                      <div key={t.id} className="relative text-xs">
                        <div className="w-2 h-2 rounded-full bg-blue-600 absolute -left-[17px] top-1" />
                        <div className="flex items-center justify-between text-slate-400 font-semibold text-[10px]">
                          <span>{t.date} {t.time} • By: {t.updatedBy}</span>
                          {t.statusTo && <span className="font-bold text-blue-600">{t.statusTo}</span>}
                        </div>
                        <p className="text-slate-700 font-medium">{t.remarks}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SETTINGS MODAL */}
      <AnimatePresence>
        {showSettingsModal && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden p-5 space-y-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center space-x-2">
                  <Settings className="w-5 h-5 text-blue-600" />
                  <h3 className="font-bold text-slate-900 text-sm">Client Issue System Settings</h3>
                </div>
                <button
                  onClick={() => setShowSettingsModal(false)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Company Name</label>
                  <input
                    type="text"
                    value={settings.companyName}
                    onChange={e => setSettings({ ...settings, companyName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Site Name</label>
                  <input
                    type="text"
                    value={settings.siteName}
                    onChange={e => setSettings({ ...settings, siteName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Supervisor Name</label>
                  <input
                    type="text"
                    value={settings.supervisorName}
                    onChange={e => setSettings({ ...settings, supervisorName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    Editable Issue Categories (Comma separated)
                  </label>
                  <textarea
                    rows={3}
                    value={settings.categories.join(', ')}
                    onChange={e => setSettings({ ...settings, categories: e.target.value.split(',').map(s => s.trim()).filter(Boolean) as any })}
                    className="w-full p-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end">
                <button
                  onClick={() => setShowSettingsModal(false)}
                  className="bg-blue-600 text-white font-bold px-4 py-2 rounded-xl"
                >
                  Save & Close Settings
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DELETE CONFIRMATION MODAL */}
      <AnimatePresence>
        {deleteConfirmId && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-3xl p-6 max-w-sm w-full space-y-4 shadow-2xl text-center"
            >
              <div className="w-12 h-12 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center mx-auto">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-800">Delete Client Issue Report?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete this report? This action is permanent and cannot be undone.
                </p>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setDeleteConfirmId(null)}
                  className="flex-1 py-3 text-slate-600 font-bold hover:bg-slate-100 rounded-xl text-xs transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={() => handleDeleteReport(deleteConfirmId)}
                  className="flex-1 py-3 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700 transition-colors shadow-lg shadow-red-600/20"
                >
                  Delete Report
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* AUDIT HISTORY RECOVERY MODAL */}
      <AnimatePresence>
        {showRecoveryModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="bg-slate-900 text-white p-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-amber-400" />
                  <div>
                    <h3 className="text-sm font-bold">Recover Previous Client Issue History</h3>
                    <p className="text-[11px] text-slate-300">Scans Audit Logs for missing or deleted report snapshots</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowRecoveryModal(false)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 overflow-y-auto flex-1 space-y-3 text-xs">
                {scanningHistory ? (
                  <div className="py-10 text-center text-slate-500">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-600" />
                    <p className="font-semibold">Scanning Firestore Audit Logs...</p>
                  </div>
                ) : recoveryError ? (
                  <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-3 font-semibold">
                    {recoveryError}
                  </div>
                ) : recoverableItems.length === 0 ? (
                  <div className="py-8 text-center space-y-2">
                    <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                    <p className="font-bold text-slate-800">All Audit-Backed Reports Are Already Present</p>
                    <p className="text-slate-500 max-w-sm mx-auto">
                      No missing Client Issue Report snapshots were found in the Client Issue audit logs.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between bg-amber-50 border border-amber-200 rounded-xl p-3">
                      <span className="font-bold text-amber-900">
                        Found {recoverableItems.length} recoverable report(s)
                      </span>
                      <button
                        onClick={handleRestoreAllMissing}
                        disabled={Boolean(restoringId)}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold disabled:opacity-50 flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore All</span>
                      </button>
                    </div>

                    {recoverableItems.map(item => (
                      <div key={item.recordId} className="border border-slate-200 rounded-xl p-3 flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-mono font-bold bg-slate-100 px-2 py-0.5 rounded text-slate-800">
                              {item.snapshot.reportId || item.recordId}
                            </span>
                            <span className="text-[10px] font-bold bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded">
                              {item.action}
                            </span>
                          </div>
                          <p className="font-bold text-slate-900 truncate">
                            {item.snapshot.issueTitle || item.snapshot.title || 'Client Issue Report'}
                          </p>
                          <p className="text-slate-500 text-[11px]">
                            {item.snapshot.area || 'MKS Site'} • {item.snapshot.date || item.date} • By {item.user}
                          </p>
                        </div>
                        <button
                          onClick={() => handleRestoreItem(item)}
                          disabled={restoringId === item.recordId}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold shrink-0 disabled:opacity-50 flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{restoringId === item.recordId ? 'Restoring...' : 'Restore'}</span>
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
