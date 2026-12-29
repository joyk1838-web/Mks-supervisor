import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  FileUp,
  History,
  Loader2,
  Plus,
  Search,
  Settings,
  X
} from 'lucide-react';
import { IsoDocumentRecord, IsoDocumentStatus, IsoDocumentHistoryEntry, SystemConfig } from '../types';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { uploadPermanentDocument } from '../services/fileUploadService';
import { upsertMasterCalendarEvent } from '../services/googleCalendarService';
import { BRAND } from '../constants/brand';
import { getSystemToday } from '../utils/timezone';
import { auth } from '../lib/firebase';

const ISO_STATUSES: IsoDocumentStatus[] = ['PENDING', 'IN PROGRESS', 'SUBMITTED', 'COMPLETED', 'OVERDUE'];

export default function IsoDocumentControlView() {
  const [docs, setDocs] = useState<IsoDocumentRecord[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING_OR_OVERDUE' | 'OVERDUE' | 'COMPLETED'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [saveBanner, setSaveBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<IsoDocumentRecord | null>(null);
  const [docName, setDocName] = useState('');
  const [docCode, setDocCode] = useState('');
  const [docCategory, setDocCategory] = useState('');
  const [responsiblePerson, setResponsiblePerson] = useState<string>(BRAND.supervisorName);
  const [requiredDate, setRequiredDate] = useState<string>(() => getSystemToday());
  const [submissionDeadline, setSubmissionDeadline] = useState<string>(() => getSystemToday());
  const [completionStatus, setCompletionStatus] = useState<IsoDocumentStatus>('PENDING');
  const [reviewDate, setReviewDate] = useState('');
  const [docVersion, setDocVersion] = useState('v1.0');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [remarks, setRemarks] = useState('');
  const [uploading, setUploading] = useState(false);

  const [historyDoc, setHistoryDoc] = useState<IsoDocumentRecord | null>(null);
  const [syncConfirmDoc, setSyncConfirmDoc] = useState<IsoDocumentRecord | null>(null);
  const [syncingCal, setSyncingCal] = useState(false);

  const today = getSystemToday();

  useEffect(() => {
    const unsubCfg = subscribeToConfig(setConfig);
    const unsubDocs = subscribeToCollection('isoDocuments', (data) => {
      const sorted = (data as IsoDocumentRecord[])
        .filter(d => !d.isArchived)
        .sort((a, b) => (a.submissionDeadline || '').localeCompare(b.submissionDeadline || ''));
      setDocs(sorted);
      setLoading(false);
    });
    return () => {
      unsubCfg();
      unsubDocs();
    };
  }, []);

  const getEffectiveStatus = (d: IsoDocumentRecord): IsoDocumentStatus => {
    if (d.completionStatus === 'COMPLETED') return 'COMPLETED';
    if (d.submissionDeadline && d.submissionDeadline < today) return 'OVERDUE';
    return d.completionStatus;
  };

  const metrics = useMemo(() => {
    let pending = 0;
    let overdue = 0;
    let completed = 0;
    docs.forEach(d => {
      const eff = getEffectiveStatus(d);
      if (eff === 'COMPLETED') completed++;
      else if (eff === 'OVERDUE') overdue++;
      else pending++;
    });
    return { total: docs.length, pending, overdue, completed };
  }, [docs, today]);

  const filteredDocs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return docs.filter(d => {
      const eff = getEffectiveStatus(d);
      if (statusFilter === 'OVERDUE' && eff !== 'OVERDUE') return false;
      if (statusFilter === 'COMPLETED' && eff !== 'COMPLETED') return false;
      if (statusFilter === 'PENDING_OR_OVERDUE' && eff === 'COMPLETED') return false;
      if (q) {
        const hay = `${d.documentCode} ${d.documentName} ${d.documentCategory} ${d.responsiblePerson}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [docs, statusFilter, searchTerm, today]);

  const openAddModal = () => {
    setEditingDoc(null);
    setDocName('');
    setDocCode('');
    setDocCategory('');
    setResponsiblePerson(config?.supervisorName || BRAND.supervisorName);
    setRequiredDate(today);
    setSubmissionDeadline(today);
    setCompletionStatus('PENDING');
    setReviewDate('');
    setDocVersion('v1.0');
    setAttachmentUrl('');
    setAttachmentName('');
    setRemarks('');
    setShowModal(true);
  };

  const openEditModal = (d: IsoDocumentRecord) => {
    setEditingDoc(d);
    setDocName(d.documentName);
    setDocCode(d.documentCode);
    setDocCategory(d.documentCategory);
    setResponsiblePerson(d.responsiblePerson);
    setRequiredDate(d.requiredDate || today);
    setSubmissionDeadline(d.submissionDeadline || today);
    setCompletionStatus(d.completionStatus);
    setReviewDate(d.reviewDate || '');
    setDocVersion(d.documentVersion || 'v1.0');
    setAttachmentUrl(d.fileAttachmentUrl || '');
    setAttachmentName(d.fileAttachmentName || '');
    setRemarks(d.remarks || '');
    setShowModal(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadPermanentDocument(file, 'iso_documents');
      setAttachmentUrl(res.url);
      setAttachmentName(res.fileName);
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Could not upload ISO document file.' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docName.trim() || !docCode.trim()) return;

    const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;
    const docId = editingDoc?.id || `ISO_${Date.now()}`;
    const entry: IsoDocumentHistoryEntry = {
      id: `ISOH-${Date.now()}`,
      date: today,
      action: editingDoc ? `Updated (${completionStatus})` : 'Configured in Master List',
      version: docVersion.trim() || 'v1.0',
      remarks: remarks.trim() || `Deadline: ${submissionDeadline}`,
      performedBy: actor
    };

    setSaveBanner({ state: 'SAVING', text: `Saving ISO record ${docCode.trim()}...` });
    try {
      await saveDocumentVerified(
        'isoDocuments',
        docId,
        {
          id: docId,
          documentName: docName.trim(),
          documentCode: docCode.trim().toUpperCase(),
          documentCategory: docCategory.trim() || 'Configured Master Document',
          responsiblePerson: responsiblePerson.trim() || actor,
          requiredDate,
          submissionDeadline,
          completionStatus,
          reviewDate,
          documentVersion: docVersion.trim() || 'v1.0',
          fileAttachmentUrl: attachmentUrl.trim(),
          fileAttachmentName: attachmentName.trim(),
          remarks: remarks.trim(),
          history: [...(editingDoc?.history || []), entry],
          businessDate: submissionDeadline || today,
          isArchived: false,
          createdBy: editingDoc?.createdBy || actor,
          createdAt: editingDoc?.createdAt || serverTimestamp()
        },
        {
          module: 'ISO Document Control',
          action: editingDoc ? 'UPDATE' : 'CREATE',
          user: actor,
          details: `${docCode.trim().toUpperCase()} — ${docName.trim()} (${completionStatus})`
        }
      );

      await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `ISO::${docId}`,
          title: `ISO Deadline [${docCode.trim().toUpperCase()}]: ${docName.trim()}`,
          description: `Category: ${docCategory.trim() || 'ISO'} · Version: ${docVersion.trim()}`,
          category: 'ISO Document Deadline',
          portal: 'INTERNAL',
          sourceModule: 'ISO Document Control',
          sourceRecordId: docId,
          sourceRoute: '/iso-documents',
          location: 'MKS Site Office',
          assignedPerson: responsiblePerson.trim() || actor,
          startDate: submissionDeadline || requiredDate || today,
          startTime: '14:00',
          endTime: '15:00',
          recurrence: 'MONTHLY',
          reminderMinutesBefore: 1440,
          status: completionStatus === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: false, actorName: actor }
      ).catch(() => {});

      setShowModal(false);
      setSaveBanner({ state: 'SAVED', text: `ISO Document ${docCode.trim().toUpperCase()} saved.` });
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Failed to save ISO document.' });
    }
  };

  const handleArchiveDoc = async (d: IsoDocumentRecord) => {
    const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;
    try {
      await saveDocumentVerified(
        'isoDocuments',
        d.id,
        { ...d, isArchived: true },
        { module: 'ISO Document Control', action: 'ARCHIVE', user: actor, details: `Archived ${d.documentCode}` }
      );
      setSaveBanner({ state: 'SAVED', text: `Archived ${d.documentCode}.` });
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Failed to archive record.' });
    }
  };

  const handleConfirmCalendarSync = async () => {
    if (!syncConfirmDoc) return;
    setSyncingCal(true);
    try {
      const res = await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `ISO::${syncConfirmDoc.id}`,
          title: `ISO Deadline [${syncConfirmDoc.documentCode}]: ${syncConfirmDoc.documentName}`,
          description: `Category: ${syncConfirmDoc.documentCategory} · Version: ${syncConfirmDoc.documentVersion}`,
          category: 'ISO Document Deadline',
          portal: 'INTERNAL',
          sourceModule: 'ISO Document Control',
          sourceRecordId: syncConfirmDoc.id,
          sourceRoute: '/iso-documents',
          location: 'MKS Site Office',
          assignedPerson: syncConfirmDoc.responsiblePerson,
          startDate: syncConfirmDoc.submissionDeadline || syncConfirmDoc.requiredDate || today,
          startTime: '14:00',
          endTime: '15:00',
          recurrence: 'MONTHLY',
          reminderMinutesBefore: 1440,
          status: syncConfirmDoc.completionStatus === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: true, actorName: BRAND.supervisorName }
      );
      setSaveBanner({
        state: res.syncStatus === 'SYNCED' ? 'SAVED' : 'FAILED',
        text:
          res.syncStatus === 'SYNCED'
            ? `${syncConfirmDoc.documentCode} deadline synced to Google Calendar.`
            : res.syncError || 'Calendar sync failed.'
      });
      setSyncConfirmDoc(null);
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Failed to sync ISO deadline.' });
    } finally {
      setSyncingCal(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            Internal Nettoyage Station · Admin-Configured Master Tracker
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            ISO Document Control
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Configure your official ISO document master list, track submission deadlines, versions, and overdue items without pre-filled placeholder requirements.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Configure ISO Document</span>
        </button>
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
          <button onClick={() => setSaveBanner(null)} className="p-1"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* KPI Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setStatusFilter('ALL')}
          className={`p-4 rounded-2xl border text-left bg-white ${statusFilter === 'ALL' ? 'ring-2 ring-[#0B4068]' : 'border-slate-200'}`}
        >
          <p className="text-xs font-semibold text-slate-500">Configured ISO Docs</p>
          <p className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-0.5">{metrics.total}</p>
        </button>
        <button
          onClick={() => setStatusFilter('PENDING_OR_OVERDUE')}
          className={`p-4 rounded-2xl border text-left bg-amber-50/70 border-amber-200 ${statusFilter === 'PENDING_OR_OVERDUE' ? 'ring-2 ring-[#0B4068]' : ''}`}
        >
          <p className="text-xs font-semibold text-amber-800">Pending / In Progress</p>
          <p className="text-2xl font-black font-mono tabular-nums text-amber-900 mt-0.5">{metrics.pending}</p>
        </button>
        <button
          onClick={() => setStatusFilter('OVERDUE')}
          className={`p-4 rounded-2xl border text-left ${metrics.overdue > 0 ? 'bg-rose-50 border-rose-200' : 'bg-white border-slate-200'} ${statusFilter === 'OVERDUE' ? 'ring-2 ring-[#0B4068]' : ''}`}
        >
          <p className="text-xs font-semibold text-rose-700">Overdue Deadlines</p>
          <p className="text-2xl font-black font-mono tabular-nums text-rose-800 mt-0.5">{metrics.overdue}</p>
        </button>
        <button
          onClick={() => setStatusFilter('COMPLETED')}
          className={`p-4 rounded-2xl border text-left bg-emerald-50/70 border-emerald-200 ${statusFilter === 'COMPLETED' ? 'ring-2 ring-[#0B4068]' : ''}`}
        >
          <p className="text-xs font-semibold text-emerald-800">Completed</p>
          <p className="text-2xl font-black font-mono tabular-nums text-emerald-900 mt-0.5">{metrics.completed}</p>
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search document code, name, category, or responsible person..."
          className="w-full text-xs font-semibold text-slate-800 focus:outline-none"
        />
      </div>

      {/* ISO Table / Empty State */}
      {loading ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
        </div>
      ) : filteredDocs.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-3">
          <Settings className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            {docs.length === 0
              ? 'No ISO Documents configured in Master List yet'
              : 'No ISO Documents match the selected filter'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Add your exact company ISO document codes, categories, review cycles, and submission deadlines via Configure ISO Document.
          </p>
          <button
            onClick={openAddModal}
            className="px-4 py-2.5 bg-[#0B4068] text-white rounded-xl text-xs font-bold"
          >
            Add First Master ISO Document
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="p-4">Code & Document Name</th>
                  <th className="p-4">Category</th>
                  <th className="p-4">Responsible</th>
                  <th className="p-4">Deadline</th>
                  <th className="p-4">Version</th>
                  <th className="p-4">Status</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.map(d => {
                  const effStatus = getEffectiveStatus(d);
                  return (
                    <tr key={d.id} className={effStatus === 'OVERDUE' ? 'bg-rose-50/40' : 'hover:bg-slate-50/70'}>
                      <td className="p-4">
                        <div className="font-mono font-black text-slate-900">{d.documentCode}</div>
                        <div className="font-bold text-slate-800 mt-0.5">{d.documentName}</div>
                        {d.fileAttachmentUrl && (
                          <a
                            href={d.fileAttachmentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline mt-1"
                          >
                            <span>{d.fileAttachmentName || 'Attachment'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="p-4 font-semibold text-slate-700">{d.documentCategory}</td>
                      <td className="p-4 font-semibold text-slate-800">{d.responsiblePerson}</td>
                      <td className="p-4 font-mono tabular-nums font-bold">
                        <span className={effStatus === 'OVERDUE' ? 'text-rose-700' : 'text-slate-800'}>
                          {d.submissionDeadline}
                        </span>
                        {d.reviewDate && (
                          <div className="text-[10px] text-slate-400 font-normal">Review: {d.reviewDate}</div>
                        )}
                      </td>
                      <td className="p-4 font-mono font-bold text-slate-700">{d.documentVersion}</td>
                      <td className="p-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                            effStatus === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : effStatus === 'OVERDUE'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {effStatus === 'COMPLETED' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                          <span>{effStatus}</span>
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setSyncConfirmDoc(d)}
                            className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg font-bold inline-flex items-center gap-1"
                            title="Sync deadline to Google Calendar"
                          >
                            <CalendarPlus className="w-3.5 h-3.5 text-blue-600" />
                          </button>
                          <button
                            onClick={() => setHistoryDoc(d)}
                            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold inline-flex items-center gap-1"
                            title="View version history"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openEditModal(d)}
                            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold"
                          >
                            Update
                          </button>
                          <button
                            onClick={() => handleArchiveDoc(d)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                            title="Archive ISO record"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-3xl max-w-xl w-full p-6 border border-slate-200 shadow-2xl space-y-4 my-8"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-black text-slate-900">
                {editingDoc ? `Edit ISO Document (${editingDoc.documentCode})` : 'Configure ISO Master Document'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-2 hover:bg-slate-100 rounded-xl">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Document Code *</label>
                <input
                  type="text"
                  value={docCode}
                  onChange={(e) => setDocCode(e.target.value)}
                  placeholder="Enter exact company code"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-900"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Document Category</label>
                <input
                  type="text"
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  placeholder="e.g. Monthly Checklist / SOP / Audit"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Document Name *</label>
              <input
                type="text"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                placeholder="Official ISO document title"
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Responsible Person</label>
                <input
                  type="text"
                  value={responsiblePerson}
                  onChange={(e) => setResponsiblePerson(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Required Date</label>
                <input
                  type="date"
                  value={requiredDate}
                  onChange={(e) => setRequiredDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Submission Deadline *</label>
                <input
                  type="date"
                  value={submissionDeadline}
                  onChange={(e) => setSubmissionDeadline(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Completion Status</label>
                <select
                  value={completionStatus}
                  onChange={(e) => setCompletionStatus(e.target.value as IsoDocumentStatus)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                >
                  {ISO_STATUSES.map(st => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Review Date</label>
                <input
                  type="date"
                  value={reviewDate}
                  onChange={(e) => setReviewDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Document Version</label>
                <input
                  type="text"
                  value={docVersion}
                  onChange={(e) => setDocVersion(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">File Attachment (PDF / DOCX / XLSX / URL)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <label className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                  <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
                  <input type="file" accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg" className="hidden" onChange={handleFileUpload} />
                </label>
                <input
                  type="url"
                  value={attachmentUrl}
                  onChange={(e) => setAttachmentUrl(e.target.value)}
                  placeholder="Or paste Drive / SharePoint document link"
                  className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Remarks</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold">
                Save ISO Document
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Version & Review History Modal */}
      {historyDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[11px] font-mono font-black text-blue-700">{historyDoc.documentCode}</p>
                <h3 className="text-base font-black text-slate-900">{historyDoc.documentName}</h3>
              </div>
              <button onClick={() => setHistoryDoc(null)} className="p-2 hover:bg-slate-100 rounded-xl">
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(historyDoc.history || []).slice().reverse().map(h => (
                <div key={h.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs space-y-0.5">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>{h.action} ({h.version})</span>
                    <span className="font-mono text-slate-500">{h.date}</span>
                  </div>
                  <p className="text-slate-600">{h.remarks}</p>
                  <p className="text-[10px] text-slate-400">By {h.performedBy}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Calendar Confirmation Modal */}
      {syncConfirmDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">Confirm Google Calendar Deadline Sync</h3>
            <p className="text-xs text-slate-600">
              Sync ISO submission deadline for <strong>{syncConfirmDoc.documentCode} — {syncConfirmDoc.documentName}</strong> ({syncConfirmDoc.submissionDeadline}) to <strong>NETTOYAGE STATION — OPERATION MASTER CALENDAR</strong>?
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSyncConfirmDoc(null)} className="px-4 py-2 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button
                disabled={syncingCal}
                onClick={handleConfirmCalendarSync}
                className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                {syncingCal && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm & Sync</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
