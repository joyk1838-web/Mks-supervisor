import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileUp,
  History,
  Loader2,
  MessageCircle,
  Plus,
  Repeat,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  X
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  InternalIssue,
  InternalIssueCategory,
  InternalIssuePriority,
  InternalIssueStatus,
  InternalIssueTimelineEntry,
  Staff,
  SystemConfig
} from '../types';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { uploadEvidencePhoto, uploadPermanentDocument } from '../services/fileUploadService';
import { upsertMasterCalendarEvent } from '../services/googleCalendarService';
import { MANAGEMENT_DIRECTORY, getManagementWhatsAppUrl } from '../constants/management';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { getSystemToday, getCurrentTimeKL } from '../utils/timezone';
import { auth } from '../lib/firebase';

const ISSUE_CATEGORIES: InternalIssueCategory[] = [
  'Worker / Cleaner Issues',
  'Manpower Shortage',
  'Worker Replacement',
  'Attendance Problems',
  'MC / UPL / AL Issues',
  'Worker Discipline',
  'Worker Performance',
  'Salary / Payroll Issues',
  'Uniform / PPE',
  'Access Card Issues',
  'Worker Complaints',
  'Customer-related operational issues',
  'Equipment / Machine Issues',
  'Chemical / Cleaning Materials',
  'Transport / Accommodation Issues',
  'Other Internal Issues'
];

const ISSUE_STATUSES: InternalIssueStatus[] = [
  'OPEN',
  'SUBMITTED',
  'ACKNOWLEDGED',
  'IN PROGRESS',
  'WAITING',
  'RESOLVED',
  'CLOSED'
];

const PRIORITIES: InternalIssuePriority[] = ['Low', 'Medium', 'High', 'Urgent'];

type AlertBucketFilter = 'ALL' | 'OVERDUE' | 'AWAITING_OE' | 'URGENT' | 'REPEATED' | 'UNRESOLVED';

const STATUS_BADGES: Record<InternalIssueStatus, string> = {
  OPEN: 'bg-slate-100 text-slate-800 border-slate-200',
  SUBMITTED: 'bg-blue-50 text-blue-700 border-blue-200',
  ACKNOWLEDGED: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  'IN PROGRESS': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  WAITING: 'bg-amber-50 text-amber-800 border-amber-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-200 text-slate-600 border-slate-300'
};

const PRIORITY_BADGES: Record<InternalIssuePriority, string> = {
  Low: 'bg-slate-100 text-slate-600 border-slate-200',
  Medium: 'bg-blue-50 text-blue-700 border-blue-200',
  High: 'bg-amber-50 text-amber-800 border-amber-200',
  Urgent: 'bg-rose-50 text-rose-700 border-rose-200'
};

export default function InternalIssuesView() {
  const [issues, setIssues] = useState<InternalIssue[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const [bucketFilter, setBucketFilter] = useState<AlertBucketFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [saveBanner, setSaveBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  // Create / Edit Issue Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingIssue, setEditingIssue] = useState<InternalIssue | null>(null);
  const [formCategory, setFormCategory] = useState<InternalIssueCategory>('Worker / Cleaner Issues');
  const [formDateReported, setFormDateReported] = useState<string>(() => getSystemToday());
  const [formStaffDocId, setFormStaffDocId] = useState<string>('');
  const [formDescription, setFormDescription] = useState('');
  const [formReportedBy, setFormReportedBy] = useState<string>(BRAND.supervisorName);
  const [formAssignedTo, setFormAssignedTo] = useState<string>('MUHD SUFYAN');
  const [formPriority, setFormPriority] = useState<InternalIssuePriority>('Medium');
  const [formActionRequired, setFormActionRequired] = useState('');
  const [formLastFollowUp, setFormLastFollowUp] = useState<string>(() => getSystemToday());
  const [formNextFollowUp, setFormNextFollowUp] = useState<string>(() => getSystemToday());
  const [formFollowUpNotes, setFormFollowUpNotes] = useState('');
  const [formOeResponse, setFormOeResponse] = useState('');
  const [formResolution, setFormResolution] = useState('');
  const [formStatus, setFormStatus] = useState<InternalIssueStatus>('SUBMITTED');
  const [formAttachments, setFormAttachments] = useState<string[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);

  // Follow-up & Timeline Drawer Modal
  const [detailIssue, setDetailIssue] = useState<InternalIssue | null>(null);
  const [followNote, setFollowNote] = useState('');
  const [followOeResponse, setFollowOeResponse] = useState('');
  const [followNextDate, setFollowNextDate] = useState(() => getSystemToday());
  const [followNewStatus, setFollowNewStatus] = useState<InternalIssueStatus>('IN PROGRESS');
  const [followResolution, setFollowResolution] = useState('');
  const [syncConfirmIssue, setSyncConfirmIssue] = useState<InternalIssue | null>(null);
  const [syncingCalendar, setSyncingCalendar] = useState(false);

  const today = getSystemToday();
  const oeContact = MANAGEMENT_DIRECTORY.find(m => m.escalationLevel === 'OE');

  useEffect(() => {
    const unsubCfg = subscribeToConfig(setConfig);
    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaffList((data as Staff[]).filter(s => !s.isArchived && s.isActive !== false));
    });
    const unsubIssues = subscribeToCollection('internalIssues', (data) => {
      const sorted = (data as InternalIssue[])
        .filter(i => !i.isArchived)
        .sort((a, b) => (b.dateReported || '').localeCompare(a.dateReported || ''));
      setIssues(sorted);
      setLoading(false);
    });
    return () => {
      unsubCfg();
      unsubStaff();
      unsubIssues();
    };
  }, []);

  // Compute repeated employee issue counts
  const employeeIssueCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const iss of issues) {
      const key = (iss.employeeId || iss.employeeName || '').trim().toLowerCase();
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [issues]);

  const isOverdue = (iss: InternalIssue) =>
    !['RESOLVED', 'CLOSED'].includes(iss.status) &&
    Boolean(iss.nextFollowUpDate) &&
    (iss.nextFollowUpDate || '') < today;

  const isAwaitingOe = (iss: InternalIssue) =>
    ['SUBMITTED', 'WAITING', 'OPEN'].includes(iss.status) && !iss.operationExecutiveResponse;

  const isRepeatedWorker = (iss: InternalIssue) => {
    const key = (iss.employeeId || iss.employeeName || '').trim().toLowerCase();
    return Boolean(key) && (employeeIssueCounts.get(key) || 0) >= 2;
  };

  const stats = useMemo(() => {
    const unresolved = issues.filter(i => !['RESOLVED', 'CLOSED'].includes(i.status));
    return {
      total: issues.length,
      unresolved: unresolved.length,
      overdue: unresolved.filter(isOverdue).length,
      awaitingOe: unresolved.filter(isAwaitingOe).length,
      urgent: unresolved.filter(i => i.priority === 'Urgent').length,
      repeated: unresolved.filter(isRepeatedWorker).length
    };
  }, [issues, employeeIssueCounts, today]);

  const filteredIssues = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return issues.filter(iss => {
      if (categoryFilter !== 'ALL' && iss.issueCategory !== categoryFilter) return false;
      if (bucketFilter === 'UNRESOLVED' && ['RESOLVED', 'CLOSED'].includes(iss.status)) return false;
      if (bucketFilter === 'OVERDUE' && !isOverdue(iss)) return false;
      if (bucketFilter === 'AWAITING_OE' && !isAwaitingOe(iss)) return false;
      if (bucketFilter === 'URGENT' && (iss.priority !== 'Urgent' || ['RESOLVED', 'CLOSED'].includes(iss.status))) return false;
      if (bucketFilter === 'REPEATED' && !isRepeatedWorker(iss)) return false;

      if (q) {
        const hay = `${iss.issueId} ${iss.issueCategory} ${iss.employeeName || ''} ${iss.employeeId || ''} ${iss.issueDescription} ${iss.assignedTo}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [issues, bucketFilter, categoryFilter, searchTerm, employeeIssueCounts, today]);

  const openCreateModal = () => {
    setEditingIssue(null);
    setFormCategory('Worker / Cleaner Issues');
    setFormDateReported(today);
    setFormStaffDocId('');
    setFormDescription('');
    setFormReportedBy(config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName);
    setFormAssignedTo('MUHD SUFYAN');
    setFormPriority('Medium');
    setFormActionRequired('');
    setFormLastFollowUp(today);
    setFormNextFollowUp(today);
    setFormFollowUpNotes('');
    setFormOeResponse('');
    setFormResolution('');
    setFormStatus('SUBMITTED');
    setFormAttachments([]);
    setShowFormModal(true);
  };

  const openEditModal = (iss: InternalIssue) => {
    setEditingIssue(iss);
    setFormCategory(iss.issueCategory);
    setFormDateReported(iss.dateReported || today);
    setFormStaffDocId(iss.staffDocId || '');
    setFormDescription(iss.issueDescription);
    setFormReportedBy(iss.reportedBy || BRAND.supervisorName);
    setFormAssignedTo(iss.assignedTo || 'MUHD SUFYAN');
    setFormPriority(iss.priority);
    setFormActionRequired(iss.actionRequired || '');
    setFormLastFollowUp(iss.lastFollowUpDate || iss.dateReported || today);
    setFormNextFollowUp(iss.nextFollowUpDate || today);
    setFormFollowUpNotes(iss.followUpNotes || '');
    setFormOeResponse(iss.operationExecutiveResponse || '');
    setFormResolution(iss.resolutionActionTaken || '');
    setFormStatus(iss.status);
    setFormAttachments(iss.supportingPhotos || []);
    setShowFormModal(true);
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    try {
      const uploaded = file.type.startsWith('image/')
        ? await uploadEvidencePhoto(file)
        : await uploadPermanentDocument(file, 'internal_issues');
      setFormAttachments(prev => [...prev, uploaded.url]);
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Attachment upload failed.' });
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSaveIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDescription.trim()) return;

    const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;
    const selectedStaff = staffList.find(s => s.id === formStaffDocId);
    const nowTime = getCurrentTimeKL();
    const docId = editingIssue?.id || `INT_ISS_${Date.now()}`;
    const issueCode =
      editingIssue?.issueId ||
      `INT-ISS-${today.slice(0, 4)}-${String(issues.length + 1).padStart(4, '0')}`;

    const timelineEntry: InternalIssueTimelineEntry = {
      id: `TL-${Date.now()}`,
      date: today,
      time: nowTime,
      action: editingIssue ? `Updated (${formStatus})` : 'Issue Reported',
      note: formFollowUpNotes.trim() || formDescription.trim(),
      oeResponse: formOeResponse.trim() || undefined,
      statusFrom: editingIssue?.status,
      statusTo: formStatus,
      recordedBy: actor,
      timestamp: new Date().toISOString()
    };

    const existingTimeline = Array.isArray(editingIssue?.timeline) ? editingIssue.timeline : [];

    setSaveBanner({ state: 'SAVING', text: `Saving ${issueCode} to database...` });
    try {
      const payload: Partial<InternalIssue> = {
        id: docId,
        issueId: issueCode,
        dateReported: formDateReported,
        issueCategory: formCategory,
        staffDocId: selectedStaff?.id || editingIssue?.staffDocId || '',
        employeeName: selectedStaff?.name || editingIssue?.employeeName || '',
        employeeId: selectedStaff?.employeeId || editingIssue?.employeeId || '',
        issueDescription: formDescription.trim(),
        reportedBy: formReportedBy.trim() || actor,
        assignedTo: formAssignedTo.trim() || 'MUHD SUFYAN',
        priority: formPriority,
        actionRequired: formActionRequired.trim(),
        lastFollowUpDate: formLastFollowUp || today,
        nextFollowUpDate: formNextFollowUp || today,
        followUpNotes: formFollowUpNotes.trim(),
        operationExecutiveResponse: formOeResponse.trim(),
        resolutionActionTaken: formResolution.trim(),
        status: formStatus,
        supportingPhotos: formAttachments,
        timeline: [...existingTimeline, timelineEntry],
        businessDate: formDateReported,
        isArchived: false,
        createdBy: editingIssue?.createdBy || actor,
        createdAt: editingIssue?.createdAt || serverTimestamp()
      };

      await saveDocumentVerified('internalIssues', docId, payload, {
        module: 'Internal Operation Issues',
        action: editingIssue ? 'UPDATE' : 'CREATE',
        user: actor,
        details: `${issueCode} · ${formCategory} (${formStatus})`
      });

      // Mirror into central Operation Master Calendar (Firestore) without touching external Google Calendar unless confirmed
      await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `INT_ISSUE::${docId}`,
          title: `OE Follow-Up [${issueCode}]: ${formCategory}${selectedStaff ? ` (${selectedStaff.name})` : ''}`,
          description: formActionRequired.trim() || formDescription.trim(),
          category: 'Operation Executive Follow-up',
          portal: 'INTERNAL',
          sourceModule: 'Internal Operation Issues',
          sourceRecordId: docId,
          sourceRoute: '/internal-issues',
          location: 'MKS Instruments, Batu Kawan',
          assignedPerson: formAssignedTo.trim() || 'MUHD SUFYAN',
          startDate: formNextFollowUp || formDateReported,
          startTime: '11:00',
          endTime: '11:30',
          recurrence: 'NONE',
          reminderMinutesBefore: 60,
          status: ['RESOLVED', 'CLOSED'].includes(formStatus) ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: false, actorName: actor }
      ).catch(() => {});

      setShowFormModal(false);
      setSaveBanner({ state: 'SAVED', text: `${issueCode} saved and timeline updated.` });
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Failed to save internal issue.' });
    }
  };

  const openFollowUpDrawer = (iss: InternalIssue) => {
    setDetailIssue(iss);
    setFollowNote('');
    setFollowOeResponse(iss.operationExecutiveResponse || '');
    setFollowNextDate(iss.nextFollowUpDate || today);
    setFollowNewStatus(iss.status);
    setFollowResolution(iss.resolutionActionTaken || '');
  };

  const handleAppendFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailIssue) return;
    if (!followNote.trim() && !followOeResponse.trim() && followNewStatus === detailIssue.status) return;

    const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;
    const entry: InternalIssueTimelineEntry = {
      id: `TL-${Date.now()}`,
      date: today,
      time: getCurrentTimeKL(),
      action: `Follow-up Logged (${followNewStatus})`,
      note: followNote.trim() || 'Status / Operation Executive response updated.',
      oeResponse: followOeResponse.trim() || undefined,
      statusFrom: detailIssue.status,
      statusTo: followNewStatus,
      recordedBy: actor,
      timestamp: new Date().toISOString()
    };

    const nextTimeline = [...(detailIssue.timeline || []), entry];
    setSaveBanner({ state: 'SAVING', text: `Updating follow-up timeline for ${detailIssue.issueId}...` });
    try {
      await saveDocumentVerified(
        'internalIssues',
        detailIssue.id,
        {
          ...detailIssue,
          lastFollowUpDate: today,
          nextFollowUpDate: followNextDate,
          followUpNotes: followNote.trim() || detailIssue.followUpNotes,
          operationExecutiveResponse: followOeResponse.trim(),
          resolutionActionTaken: followResolution.trim(),
          status: followNewStatus,
          timeline: nextTimeline
        },
        {
          module: 'Internal Operation Issues',
          action: 'UPDATE',
          user: actor,
          details: `Follow-up added to ${detailIssue.issueId} -> ${followNewStatus}`
        }
      );

      setDetailIssue({
        ...detailIssue,
        lastFollowUpDate: today,
        nextFollowUpDate: followNextDate,
        operationExecutiveResponse: followOeResponse.trim(),
        resolutionActionTaken: followResolution.trim(),
        status: followNewStatus,
        timeline: nextTimeline
      });
      setFollowNote('');
      setSaveBanner({ state: 'SAVED', text: `Follow-up recorded for ${detailIssue.issueId}.` });
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Could not log follow-up.' });
    }
  };

  const buildWhatsAppEscalation = (iss: InternalIssue) => {
    const lines = [
      `*NETTOYAGE STATION — INTERNAL OPERATION ISSUE*`,
      `Site: MKS Instruments, Batu Kawan`,
      `Issue ID: ${iss.issueId}`,
      `Category: ${iss.issueCategory}`,
      `Priority: ${iss.priority} | Status: ${iss.status}`,
      iss.employeeName ? `Employee: ${iss.employeeName}${iss.employeeId ? ` (${iss.employeeId})` : ''}` : null,
      `Date Reported: ${iss.dateReported}`,
      `Assigned To: ${iss.assignedTo}`,
      `Description: ${iss.issueDescription}`,
      iss.actionRequired ? `Action Required: ${iss.actionRequired}` : null,
      iss.nextFollowUpDate ? `Next Follow-up: ${iss.nextFollowUpDate}` : null,
      iss.operationExecutiveResponse ? `OE Response: ${iss.operationExecutiveResponse}` : null,
      `Reported By: ${iss.reportedBy}`
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleShareSingleWhatsApp = (iss: InternalIssue) => {
    const msg = buildWhatsAppEscalation(iss);
    const targetUrl = getManagementWhatsAppUrl(oeContact?.phone || '01156571437', msg);
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  };

  const handleExportPdf = () => {
    const doc = new jsPDF('l', 'mm', 'a4');
    const logo = getNettoyageLogo();
    if (logo) {
      try {
        doc.addImage(logo, 'PNG', 14, 10, 42, 12);
      } catch {
        // Skip logo on draw error
      }
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('NETTOYAGE STATION — INTERNAL OPERATION ISSUES & OE FOLLOW-UP REPORT', 62, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Site: MKS Instruments, Batu Kawan  |  Generated: ${today} ${getCurrentTimeKL()} MYT  |  Total: ${filteredIssues.length}`, 62, 22);

    autoTable(doc, {
      startY: 28,
      head: [['Issue ID', 'Date', 'Category', 'Employee', 'Priority', 'Assigned To', 'Next Follow-up', 'Status', 'OE Response / Action']],
      body: filteredIssues.map(i => [
        i.issueId,
        i.dateReported,
        i.issueCategory,
        i.employeeName ? `${i.employeeName}${i.employeeId ? ` (${i.employeeId})` : ''}` : '-',
        i.priority,
        i.assignedTo,
        i.nextFollowUpDate || '-',
        i.status,
        i.operationExecutiveResponse || i.actionRequired || i.issueDescription.slice(0, 60)
      ]),
      styles: { fontSize: 7.5, cellPadding: 2.2 },
      headStyles: { fillColor: [11, 64, 104], textColor: 255 }
    });
    doc.save(`Nettoyage_Internal_Issues_${today}.pdf`);
  };

  const handleConfirmSyncGoogleCalendar = async () => {
    if (!syncConfirmIssue) return;
    setSyncingCalendar(true);
    try {
      const res = await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `INT_ISSUE::${syncConfirmIssue.id}`,
          title: `OE Follow-Up [${syncConfirmIssue.issueId}]: ${syncConfirmIssue.issueCategory}${syncConfirmIssue.employeeName ? ` (${syncConfirmIssue.employeeName})` : ''}`,
          description: `${syncConfirmIssue.issueDescription}\nAction: ${syncConfirmIssue.actionRequired}`,
          category: 'Operation Executive Follow-up',
          portal: 'INTERNAL',
          sourceModule: 'Internal Operation Issues',
          sourceRecordId: syncConfirmIssue.id,
          sourceRoute: '/internal-issues',
          location: 'MKS Instruments, Batu Kawan',
          assignedPerson: syncConfirmIssue.assignedTo || 'MUHD SUFYAN',
          startDate: syncConfirmIssue.nextFollowUpDate || syncConfirmIssue.dateReported || today,
          startTime: '11:00',
          endTime: '11:30',
          recurrence: 'NONE',
          reminderMinutesBefore: 60,
          status: ['RESOLVED', 'CLOSED'].includes(syncConfirmIssue.status) ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: true, actorName: BRAND.supervisorName }
      );
      setSaveBanner({
        state: res.syncStatus === 'SYNCED' ? 'SAVED' : 'FAILED',
        text:
          res.syncStatus === 'SYNCED'
            ? `${syncConfirmIssue.issueId} synced to Google Calendar.`
            : res.syncError || 'Calendar sync pending authorization.'
      });
      setSyncConfirmIssue(null);
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Google Calendar sync failed.' });
    } finally {
      setSyncingCalendar(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            Internal Nettoyage Station · Operation Executive Escalation
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            Internal Operation Issues & Follow-Up
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Track manpower, discipline, payroll, uniform/PPE, access cards, and machine issues with OE MUHD SUFYAN ({oeContact?.phone || '01156571437'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportPdf}
            className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-700" />
            <span>PDF Report</span>
          </button>

          <button
            onClick={openCreateModal}
            className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Log Internal Issue</span>
          </button>
        </div>
      </header>

      {saveBanner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
            saveBanner.state === 'SAVED'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : saveBanner.state === 'SAVING'
              ? 'bg-blue-50 border-blue-200 text-blue-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{saveBanner.state}: {saveBanner.text}</span>
          <button onClick={() => setSaveBanner(null)} className="p-1 hover:opacity-70" aria-label="Dismiss status">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Automated Alert Highlights */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {(
          [
            { id: 'ALL', label: 'All Records', value: stats.total, tone: 'bg-white border-slate-200 text-slate-900' },
            { id: 'UNRESOLVED', label: 'Unresolved', value: stats.unresolved, tone: 'bg-white border-slate-200 text-slate-900' },
            { id: 'OVERDUE', label: 'Overdue Follow-ups', value: stats.overdue, tone: stats.overdue > 0 ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-white border-slate-200 text-slate-800' },
            { id: 'AWAITING_OE', label: 'Awaiting OE Reply', value: stats.awaitingOe, tone: stats.awaitingOe > 0 ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-white border-slate-200 text-slate-800' },
            { id: 'URGENT', label: 'Urgent Issues', value: stats.urgent, tone: stats.urgent > 0 ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-white border-slate-200 text-slate-800' },
            { id: 'REPEATED', label: 'Repeated Worker', value: stats.repeated, tone: stats.repeated > 0 ? 'bg-purple-50 border-purple-200 text-purple-800' : 'bg-white border-slate-200 text-slate-800' }
          ] as Array<{ id: AlertBucketFilter; label: string; value: number; tone: string }>
        ).map(tile => (
          <button
            key={tile.id}
            onClick={() => setBucketFilter(tile.id)}
            className={`p-3.5 rounded-2xl border text-left transition-all ${tile.tone} ${
              bucketFilter === tile.id ? 'ring-2 ring-[#0B4068]' : 'hover:border-slate-300'
            }`}
          >
            <p className="text-[11px] font-semibold opacity-80 truncate">{tile.label}</p>
            <p className="text-xl font-black font-mono tabular-nums mt-0.5">{tile.value}</p>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Issue ID, employee name/ID, category, or description..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by issue category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
        >
          <option value="ALL">All 16 Categories ({issues.length})</option>
          {ISSUE_CATEGORIES.map(c => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      {/* Issue Cards List */}
      {loading ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
        </div>
      ) : filteredIssues.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-2">
          <ShieldAlert className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">No internal operation issues match the active filters</p>
          <button
            onClick={openCreateModal}
            className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold"
          >
            Log First Issue
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredIssues.map(iss => {
            const overdueFlag = isOverdue(iss);
            const awaitingFlag = isAwaitingOe(iss);
            const repeatedFlag = isRepeatedWorker(iss);

            return (
              <div
                key={iss.id}
                className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-black text-slate-900">{iss.issueId}</span>
                      <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${STATUS_BADGES[iss.status]}`}>
                        {iss.status}
                      </span>
                      <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${PRIORITY_BADGES[iss.priority]}`}>
                        {iss.priority}
                      </span>
                      <span className="text-xs font-bold text-blue-800">{iss.issueCategory}</span>

                      {overdueFlag && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-600 text-white text-[10px] font-black">
                          <Clock className="w-3 h-3" /> OVERDUE FOLLOW-UP
                        </span>
                      )}
                      {awaitingFlag && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black">
                          AWAITING OE
                        </span>
                      )}
                      {repeatedFlag && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-purple-100 text-purple-900 border border-purple-300 text-[10px] font-black">
                          <Repeat className="w-3 h-3" /> REPEATED WORKER
                        </span>
                      )}
                    </div>

                    <p className="text-sm font-bold text-slate-900 leading-snug">{iss.issueDescription}</p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>Reported: <strong className="text-slate-700 font-mono tabular-nums">{iss.dateReported}</strong></span>
                      {iss.employeeName && (
                        <span>
                          Worker: <strong className="text-slate-800">{iss.employeeName}</strong>
                          {iss.employeeId ? ` (${iss.employeeId})` : ''}
                        </span>
                      )}
                      <span>Assigned: <strong className="text-slate-700">{iss.assignedTo}</strong></span>
                      {iss.nextFollowUpDate && (
                        <span>
                          Next Follow-up: <strong className={overdueFlag ? 'text-rose-700 font-mono tabular-nums' : 'text-slate-700 font-mono tabular-nums'}>{iss.nextFollowUpDate}</strong>
                        </span>
                      )}
                    </div>

                    {(iss.operationExecutiveResponse || iss.actionRequired) && (
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs space-y-1">
                        {iss.actionRequired && (
                          <p className="text-slate-700"><strong className="text-slate-900">Action Required:</strong> {iss.actionRequired}</p>
                        )}
                        {iss.operationExecutiveResponse && (
                          <p className="text-blue-900"><strong>OE Response:</strong> {iss.operationExecutiveResponse}</p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      onClick={() => openFollowUpDrawer(iss)}
                      className="px-3 py-2 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Follow-Up ({iss.timeline?.length || 1})</span>
                    </button>

                    <button
                      onClick={() => handleShareSingleWhatsApp(iss)}
                      className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp OE</span>
                    </button>

                    <button
                      onClick={() => setSyncConfirmIssue(iss)}
                      className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <CalendarPlus className="w-3.5 h-3.5 text-blue-600" />
                      <span>Sync Calendar</span>
                    </button>

                    <button
                      onClick={() => openEditModal(iss)}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveIssue}
            className="bg-white rounded-3xl max-w-2xl w-full p-6 border border-slate-200 shadow-2xl space-y-4 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">Internal Nettoyage Station</p>
                <h3 className="text-lg font-black text-slate-900">
                  {editingIssue ? `Update ${editingIssue.issueId}` : 'Log Internal Operation Issue'}
                </h3>
              </div>
              <button type="button" onClick={() => setShowFormModal(false)} className="p-2 hover:bg-slate-100 rounded-xl">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Issue Category *</label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as InternalIssueCategory)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                >
                  {ISSUE_CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Date Reported *</label>
                <input
                  type="date"
                  value={formDateReported}
                  onChange={(e) => setFormDateReported(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Linked Employee (Employee Master)</label>
                <select
                  value={formStaffDocId}
                  onChange={(e) => setFormStaffDocId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                >
                  <option value="">-- Site-wide / Non-employee specific --</option>
                  {staffList.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.employeeId ? `(${s.employeeId})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Priority *</label>
                <select
                  value={formPriority}
                  onChange={(e) => setFormPriority(e.target.value as InternalIssuePriority)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                >
                  {PRIORITIES.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Assigned To (OE / HOD)</label>
                <input
                  type="text"
                  value={formAssignedTo}
                  onChange={(e) => setFormAssignedTo(e.target.value)}
                  placeholder="MUHD SUFYAN / RAYMOND YEAP"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                <select
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as InternalIssueStatus)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                >
                  {ISSUE_STATUSES.map(st => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Last Follow-up Date</label>
                <input
                  type="date"
                  value={formLastFollowUp}
                  onChange={(e) => setFormLastFollowUp(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Next Follow-up Date</label>
                <input
                  type="date"
                  value={formNextFollowUp}
                  onChange={(e) => setFormNextFollowUp(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Issue Description *</label>
              <textarea
                rows={3}
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Describe exact operational issue, worker details, or material shortage..."
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Action Required</label>
                <input
                  type="text"
                  value={formActionRequired}
                  onChange={(e) => setFormActionRequired(e.target.value)}
                  placeholder="Replacement worker / Payroll check / PPE issuance"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Operation Executive Response</label>
                <input
                  type="text"
                  value={formOeResponse}
                  onChange={(e) => setFormOeResponse(e.target.value)}
                  placeholder="Response from Muhd Sufyan..."
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Follow-Up Notes</label>
                <input
                  type="text"
                  value={formFollowUpNotes}
                  onChange={(e) => setFormFollowUpNotes(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Resolution / Action Taken</label>
                <input
                  type="text"
                  value={formResolution}
                  onChange={(e) => setFormResolution(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Supporting Photos / Documents</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                  {uploadingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                  <span>{uploadingFile ? 'Uploading...' : 'Attach File / Photo'}</span>
                  <input type="file" accept="image/*,.pdf,.docx,.xlsx" className="hidden" onChange={handleAttachmentUpload} />
                </label>
                {formAttachments.map((url, idx) => (
                  <a
                    key={idx}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                  >
                    <span>File #{idx + 1}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button type="button" onClick={() => setShowFormModal(false)} className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold">
                Save Internal Issue
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Follow-Up & Immutable Timeline Drawer Modal */}
      {detailIssue && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 border border-slate-200 shadow-2xl space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono font-black text-blue-700">{detailIssue.issueId} · {detailIssue.issueCategory}</p>
                <h3 className="text-lg font-black text-slate-900 mt-0.5">{detailIssue.issueDescription}</h3>
              </div>
              <button onClick={() => setDetailIssue(null)} className="p-2 hover:bg-slate-100 rounded-xl">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            {/* Append New Follow-Up Form */}
            <form onSubmit={handleAppendFollowUp} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-blue-600" />
                <span>Record Operation Executive Follow-Up</span>
              </h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                  <select
                    value={followNewStatus}
                    onChange={(e) => setFollowNewStatus(e.target.value as InternalIssueStatus)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                  >
                    {ISSUE_STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Next Follow-Up Date</label>
                  <input
                    type="date"
                    value={followNextDate}
                    onChange={(e) => setFollowNextDate(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Follow-Up Update Note</label>
                <input
                  type="text"
                  value={followNote}
                  onChange={(e) => setFollowNote(e.target.value)}
                  placeholder="Called OE / Sent reminder / Replacement scheduled..."
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">OE Response</label>
                  <input
                    type="text"
                    value={followOeResponse}
                    onChange={(e) => setFollowOeResponse(e.target.value)}
                    placeholder="Feedback from Operation Executive..."
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Resolution Taken</label>
                  <input
                    type="text"
                    value={followResolution}
                    onChange={(e) => setFollowResolution(e.target.value)}
                    placeholder="Final closure action..."
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-800"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button type="submit" className="px-4 py-2 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold">
                  Append Timeline Entry
                </button>
              </div>
            </form>

            {/* Immutable Follow-up Timeline */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
                Follow-Up History & Audit Timeline ({detailIssue.timeline?.length || 0})
              </h4>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {(detailIssue.timeline || [])
                  .slice()
                  .reverse()
                  .map(entry => (
                    <div key={entry.id} className="p-3 rounded-2xl bg-white border border-slate-200 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-slate-900">{entry.action}</span>
                        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {entry.date} {entry.time}
                        </span>
                      </div>
                      <p className="text-slate-700">{entry.note}</p>
                      {entry.oeResponse && (
                        <p className="text-blue-800 font-semibold">OE Response: {entry.oeResponse}</p>
                      )}
                      <p className="text-[10px] text-slate-400">Recorded by {entry.recordedBy}</p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Confirmation Modal before Google Calendar mutation */}
      {syncConfirmIssue && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">Confirm Google Calendar Event Sync</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              This will create or update a follow-up reminder in your Google Calendar (<strong>NETTOYAGE STATION — OPERATION MASTER CALENDAR</strong>) for{' '}
              <strong>{syncConfirmIssue.issueId}</strong> scheduled on{' '}
              <strong className="font-mono">{syncConfirmIssue.nextFollowUpDate || syncConfirmIssue.dateReported}</strong>.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSyncConfirmIssue(null)}
                className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={syncingCalendar}
                onClick={handleConfirmSyncGoogleCalendar}
                className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
              >
                {syncingCalendar && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm & Sync</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
