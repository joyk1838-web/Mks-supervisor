import React, { useEffect, useMemo, useState } from 'react';
import { addDays, format, getISOWeek, startOfWeek } from 'date-fns';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Download,
  ExternalLink,
  FileUp,
  Loader2,
  Plus,
  Presentation,
  X
} from 'lucide-react';
import { SystemConfig, WeeklyPptRecord, WeeklyPptStatus } from '../types';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { uploadPermanentDocument } from '../services/fileUploadService';
import { upsertMasterCalendarEvent } from '../services/googleCalendarService';
import { BRAND } from '../constants/brand';
import { getSystemToday } from '../utils/timezone';
import { auth } from '../lib/firebase';

const PPT_STATUSES: WeeklyPptStatus[] = ['NOT STARTED', 'IN PROGRESS', 'READY', 'SUBMITTED'];

function getCurrentThursdayDeadline(): { weekLabel: string; thursdayDate: string } {
  const now = new Date();
  const monday = startOfWeek(now, { weekStartsOn: 1 });
  const thursday = addDays(monday, 3);
  const weekNum = getISOWeek(now);
  return {
    weekLabel: `${now.getFullYear()}-W${String(weekNum).padStart(2, '0')}`,
    thursdayDate: format(thursday, 'yyyy-MM-dd')
  };
}

export default function WeeklyPptTrackerView() {
  const [records, setRecords] = useState<WeeklyPptRecord[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<WeeklyPptRecord | null>(null);
  const [reportingWeek, setReportingWeek] = useState(() => getCurrentThursdayDeadline().weekLabel);
  const [thursdayDeadline, setThursdayDeadline] = useState(() => getCurrentThursdayDeadline().thursdayDate);
  const [meetingDate, setMeetingDate] = useState(() => getCurrentThursdayDeadline().thursdayDate);
  const [preparedBy, setPreparedBy] = useState<string>(BRAND.supervisorName);
  const [status, setStatus] = useState<WeeklyPptStatus>('IN PROGRESS');
  const [fileUrl, setFileUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSizeBytes, setFileSizeBytes] = useState<number | undefined>(undefined);
  const [remarks, setRemarks] = useState('');
  const [uploading, setUploading] = useState(false);

  const [syncConfirm, setSyncConfirm] = useState<WeeklyPptRecord | null>(null);
  const [syncingCal, setSyncingCal] = useState(false);

  const today = getSystemToday();
  const currentTarget = useMemo(() => getCurrentThursdayDeadline(), []);

  useEffect(() => {
    const uCfg = subscribeToConfig(setConfig);
    const uPpt = subscribeToCollection('weeklyPptRecords', (d) => {
      setRecords(
        (d as WeeklyPptRecord[])
          .filter(p => !p.isArchived)
          .sort((a, b) => (b.thursdayDeadline || '').localeCompare(a.thursdayDeadline || ''))
      );
      setLoading(false);
    });
    return () => {
      uCfg();
      uPpt();
    };
  }, []);

  const currentWeekRecord = useMemo(
    () => records.find(r => r.reportingWeek === currentTarget.weekLabel || r.thursdayDeadline === currentTarget.thursdayDate),
    [records, currentTarget]
  );

  const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;

  const openAdd = () => {
    setEditing(null);
    setReportingWeek(currentTarget.weekLabel);
    setThursdayDeadline(currentTarget.thursdayDate);
    setMeetingDate(currentTarget.thursdayDate);
    setPreparedBy(actor);
    setStatus('IN PROGRESS');
    setFileUrl('');
    setFileName('');
    setFileSizeBytes(undefined);
    setRemarks('');
    setShowModal(true);
  };

  const openEdit = (r: WeeklyPptRecord) => {
    setEditing(r);
    setReportingWeek(r.reportingWeek);
    setThursdayDeadline(r.thursdayDeadline);
    setMeetingDate(r.meetingDate || r.thursdayDeadline);
    setPreparedBy(r.preparedBy);
    setStatus(r.status);
    setFileUrl(r.fileUrl || '');
    setFileName(r.fileName || '');
    setFileSizeBytes(r.fileSizeBytes);
    setRemarks(r.remarks || '');
    setShowModal(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadPermanentDocument(file, 'weekly_ppt');
      setFileUrl(uploaded.url);
      setFileName(uploaded.fileName);
      setFileSizeBytes(uploaded.sizeBytes);
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'File upload failed.' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = editing?.id || `PPT_${reportingWeek.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    setBanner({ state: 'SAVING', text: `Saving Weekly PPT tracker for ${reportingWeek}...` });
    try {
      await saveDocumentVerified(
        'weeklyPptRecords',
        id,
        {
          id,
          reportingWeek: reportingWeek.trim(),
          meetingDate,
          thursdayDeadline,
          preparedBy: preparedBy.trim() || actor,
          status,
          fileUrl: fileUrl.trim(),
          fileName: fileName.trim(),
          fileSizeBytes: fileSizeBytes || 0,
          remarks: remarks.trim(),
          submittedAt: status === 'SUBMITTED' ? new Date().toISOString() : editing?.submittedAt || '',
          businessDate: thursdayDeadline,
          isArchived: false,
          createdBy: editing?.createdBy || actor,
          createdAt: editing?.createdAt || serverTimestamp()
        },
        {
          module: 'Weekly PPT Tracker',
          action: editing ? 'UPDATE' : 'CREATE',
          user: actor,
          details: `${reportingWeek} (${status}) · Deadline ${thursdayDeadline}`
        }
      );

      await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `WEEKLY_PPT::${thursdayDeadline}`,
          title: `Weekly Meeting PPT Deadline (${reportingWeek})`,
          description: `Prepare & upload weekly presentation before Thursday meeting. Status: ${status}`,
          category: 'Thursday PPT Deadline',
          portal: 'SUPERVISOR',
          sourceModule: 'Weekly PPT Tracker',
          sourceRecordId: id,
          sourceRoute: '/weekly-ppt',
          location: 'MKS Meeting Room / Management',
          assignedPerson: preparedBy.trim() || actor,
          startDate: thursdayDeadline,
          startTime: '09:00',
          endTime: '10:00',
          recurrence: 'WEEKLY',
          reminderMinutesBefore: 1440,
          status: status === 'SUBMITTED' || status === 'READY' ? 'COMPLETED' : thursdayDeadline < today ? 'OVERDUE' : 'SCHEDULED'
        },
        { syncNowToGoogle: false, actorName: actor }
      ).catch(() => {});

      setShowModal(false);
      setBanner({ state: 'SAVED', text: `Weekly PPT (${reportingWeek}) saved.` });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Failed to save PPT tracker.' });
    }
  };

  const handleConfirmCalendarSync = async () => {
    if (!syncConfirm) return;
    setSyncingCal(true);
    try {
      const res = await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `WEEKLY_PPT::${syncConfirm.thursdayDeadline}`,
          title: `Weekly Meeting PPT Deadline (${syncConfirm.reportingWeek})`,
          description: `Status: ${syncConfirm.status} · File: ${syncConfirm.fileName || 'Pending upload'}`,
          category: 'Thursday PPT Deadline',
          portal: 'SUPERVISOR',
          sourceModule: 'Weekly PPT Tracker',
          sourceRecordId: syncConfirm.id,
          sourceRoute: '/weekly-ppt',
          location: 'MKS Meeting Room / Management',
          assignedPerson: syncConfirm.preparedBy,
          startDate: syncConfirm.thursdayDeadline,
          startTime: '09:00',
          endTime: '10:00',
          recurrence: 'WEEKLY',
          reminderMinutesBefore: 1440,
          status: syncConfirm.status === 'SUBMITTED' || syncConfirm.status === 'READY' ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: true, actorName: actor }
      );
      setBanner({
        state: res.syncStatus === 'SYNCED' ? 'SAVED' : 'FAILED',
        text: res.syncStatus === 'SYNCED' ? `Thursday PPT deadline synced to Google Calendar.` : res.syncError || 'Sync failed.'
      });
      setSyncConfirm(null);
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Sync failed.' });
    } finally {
      setSyncingCal(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            Supervisor Portal · Weekly Responsibility #3 (Before Thursday)
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            Weekly Meeting Presentation (PPT) Tracker
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Prepare, upload PPT/PDF deck, and track submission readiness before Thursday weekly review.
          </p>
        </div>

        <button
          onClick={openAdd}
          className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Prepare / Update Weekly PPT</span>
        </button>
      </header>

      {/* Current Week Deadline Warning */}
      <div
        className={`rounded-3xl p-5 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          currentWeekRecord?.status === 'SUBMITTED' || currentWeekRecord?.status === 'READY'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
            : 'bg-amber-50 border-amber-200 text-amber-900'
        }`}
      >
        <div className="flex items-start gap-3">
          {currentWeekRecord?.status === 'SUBMITTED' || currentWeekRecord?.status === 'READY' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          )}
          <div>
            <h3 className="text-sm font-black">
              This Week ({currentTarget.weekLabel}) Thursday Deadline: <span className="font-mono">{currentTarget.thursdayDate}</span>
            </h3>
            <p className="text-xs mt-0.5">
              Status:{' '}
              <strong>{currentWeekRecord ? currentWeekRecord.status : 'NOT STARTED — Upload PPT/PDF before Thursday'}</strong>
            </p>
          </div>
        </div>
        <button
          onClick={() => (currentWeekRecord ? openEdit(currentWeekRecord) : openAdd())}
          className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0"
        >
          {currentWeekRecord ? 'Update This Week PPT' : 'Start This Week PPT'}
        </button>
      </div>

      {banner && (
        <div className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
          banner.state === 'SAVED' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
          banner.state === 'SAVING' ? 'bg-blue-50 border-blue-200 text-blue-800' : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{banner.state}: {banner.text}</span>
          <button onClick={() => setBanner(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-2">
          <Presentation className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">No weekly presentations logged yet</p>
        </div>
      ) : (
        <div className="space-y-3">
          {records.map(r => (
            <div key={r.id} className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-black text-slate-900">{r.reportingWeek}</span>
                  <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                    r.status === 'SUBMITTED'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : r.status === 'READY'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}>
                    {r.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600 font-mono tabular-nums">
                  Thursday Deadline: {r.thursdayDeadline} · Prepared by: {r.preparedBy}
                </p>
                {r.remarks && <p className="text-xs text-slate-700">{r.remarks}</p>}
                {r.fileUrl && (
                  <a
                    href={r.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:underline pt-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{r.fileName || 'Download Presentation'}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setSyncConfirm(r)}
                  className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold flex items-center gap-1.5"
                >
                  <CalendarPlus className="w-3.5 h-3.5 text-blue-600" />
                  <span>Sync Calendar</span>
                </button>
                <button
                  onClick={() => openEdit(r)}
                  className="px-3.5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
                >
                  Update
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-lg w-full p-6 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Weekly PPT Tracker ({reportingWeek})</h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Reporting Week</label>
                <input type="text" value={reportingWeek} onChange={(e) => setReportingWeek(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" required />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as WeeklyPptStatus)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                  {PPT_STATUSES.map(st => <option key={st} value={st}>{st}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Thursday Deadline</label>
                <input type="date" value={thursdayDeadline} onChange={(e) => setThursdayDeadline(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Prepared By</label>
                <input type="text" value={preparedBy} onChange={(e) => setPreparedBy(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Upload PPT / PDF Deck (or paste Drive link)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <label className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                  {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                  <span>{uploading ? 'Uploading...' : 'Upload PPT/PDF'}</span>
                  <input type="file" accept=".pptx,.ppt,.pdf" className="hidden" onChange={handleFileUpload} />
                </label>
                <input type="url" value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} placeholder="https://..." className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
              </div>
              {fileName && <p className="text-[11px] text-blue-700 font-semibold mt-1">Attached: {fileName}</p>}
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Remarks</label>
              <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Weekly PPT</button>
            </div>
          </form>
        </div>
      )}

      {syncConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">Confirm Google Calendar Sync</h3>
            <p className="text-xs text-slate-600">
              Sync Weekly Meeting PPT reminder for <strong>{syncConfirm.reportingWeek}</strong> (Deadline: {syncConfirm.thursdayDeadline}) to Google Calendar?
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setSyncConfirm(null)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button disabled={syncingCal} onClick={handleConfirmCalendarSync} className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold flex items-center gap-1.5">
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
