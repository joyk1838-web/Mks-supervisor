import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  ExternalLink,
  FileUp,
  Loader2,
  Plus,
  Users,
  X
} from 'lucide-react';
import { MeetingRecord, SystemConfig } from '../types';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { uploadPermanentDocument } from '../services/fileUploadService';
import { upsertMasterCalendarEvent } from '../services/googleCalendarService';
import { BRAND } from '../constants/brand';
import { getSystemToday } from '../utils/timezone';
import { auth } from '../lib/firebase';

export default function MeetingRecordsView({ scope }: { scope: 'CLIENT' | 'INTERNAL' }) {
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveBanner, setSaveBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<MeetingRecord | null>(null);
  const [title, setTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(() => getSystemToday());
  const [meetingTime, setMeetingTime] = useState('10:00');
  const [location, setLocation] = useState('MKS Meeting Room');
  const [chairperson, setChairperson] = useState<string>(BRAND.supervisorName);
  const [attendees, setAttendees] = useState('');
  const [agenda, setAgenda] = useState('');
  const [minutesSummary, setMinutesSummary] = useState('');
  const [actionItems, setActionItems] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [status, setStatus] = useState<'SCHEDULED' | 'COMPLETED' | 'CANCELLED'>('COMPLETED');
  const [uploading, setUploading] = useState(false);

  const [syncConfirm, setSyncConfirm] = useState<MeetingRecord | null>(null);
  const [syncingCal, setSyncingCal] = useState(false);

  useEffect(() => {
    const unsubCfg = subscribeToConfig(setConfig);
    const unsub = subscribeToCollection('meetingRecords', (data) => {
      setMeetings(
        (data as MeetingRecord[])
          .filter(m => !m.isArchived && m.meetingScope === scope)
          .sort((a, b) => (b.meetingDate || '').localeCompare(a.meetingDate || ''))
      );
      setLoading(false);
    });
    return () => {
      unsubCfg();
      unsub();
    };
  }, [scope]);

  const openAdd = () => {
    setEditing(null);
    setTitle('');
    setMeetingDate(getSystemToday());
    setMeetingTime('10:00');
    setLocation(scope === 'CLIENT' ? 'MKS Instruments Meeting Room' : 'Nettoyage Site Office');
    setChairperson(config?.supervisorName || BRAND.supervisorName);
    setAttendees('');
    setAgenda('');
    setMinutesSummary('');
    setActionItems('');
    setAttachmentUrl('');
    setAttachmentName('');
    setStatus('COMPLETED');
    setShowModal(true);
  };

  const openEdit = (m: MeetingRecord) => {
    setEditing(m);
    setTitle(m.title);
    setMeetingDate(m.meetingDate);
    setMeetingTime(m.meetingTime || '10:00');
    setLocation(m.location);
    setChairperson(m.chairperson);
    setAttendees(m.attendees);
    setAgenda(m.agenda);
    setMinutesSummary(m.minutesSummary);
    setActionItems(m.actionItems || '');
    setAttachmentUrl(m.attachmentUrl || '');
    setAttachmentName(m.attachmentName || '');
    setStatus(m.status);
    setShowModal(true);
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadPermanentDocument(file, `meetings_${scope.toLowerCase()}`);
      setAttachmentUrl(res.url);
      setAttachmentName(res.fileName);
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'File upload failed.' });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;
    const docId = editing?.id || `MTG_${scope}_${Date.now()}`;
    const code = editing?.meetingId || `MTG-${scope === 'CLIENT' ? 'CL' : 'IN'}-${String(meetings.length + 1).padStart(3, '0')}`;

    setSaveBanner({ state: 'SAVING', text: `Saving ${code}...` });
    try {
      await saveDocumentVerified(
        'meetingRecords',
        docId,
        {
          id: docId,
          meetingId: code,
          meetingScope: scope,
          title: title.trim(),
          meetingDate,
          meetingTime,
          location: location.trim(),
          chairperson: chairperson.trim() || actor,
          attendees: attendees.trim(),
          agenda: agenda.trim(),
          minutesSummary: minutesSummary.trim(),
          actionItems: actionItems.trim(),
          attachmentUrl: attachmentUrl.trim(),
          attachmentName: attachmentName.trim(),
          status,
          businessDate: meetingDate,
          isArchived: false,
          createdBy: editing?.createdBy || actor,
          createdAt: editing?.createdAt || serverTimestamp()
        },
        {
          module: scope === 'CLIENT' ? 'Client Meetings' : 'Internal Meetings',
          action: editing ? 'UPDATE' : 'CREATE',
          user: actor,
          details: `${code} — ${title.trim()} (${meetingDate})`
        }
      );

      await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `MEETING::${docId}`,
          title: `${scope === 'CLIENT' ? 'Customer Meeting' : 'Internal Meeting'}: ${title.trim()}`,
          description: agenda.trim() || minutesSummary.trim(),
          category: scope === 'CLIENT' ? 'Customer Meeting' : 'Weekly Meeting',
          portal: scope === 'CLIENT' ? 'CLIENT' : 'INTERNAL',
          sourceModule: 'Meeting Records',
          sourceRecordId: docId,
          sourceRoute: scope === 'CLIENT' ? '/client-meetings' : '/internal-meetings',
          location: location.trim(),
          assignedPerson: chairperson.trim() || actor,
          startDate: meetingDate,
          startTime: meetingTime || '10:00',
          endTime: meetingTime || '11:00',
          recurrence: 'NONE',
          reminderMinutesBefore: 30,
          status: status === 'COMPLETED' ? 'COMPLETED' : status === 'CANCELLED' ? 'CANCELLED' : 'SCHEDULED'
        },
        { syncNowToGoogle: false, actorName: actor }
      ).catch(() => {});

      setShowModal(false);
      setSaveBanner({ state: 'SAVED', text: `${code} saved.` });
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Could not save meeting record.' });
    }
  };

  const handleConfirmCalendarSync = async () => {
    if (!syncConfirm) return;
    setSyncingCal(true);
    try {
      const res = await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `MEETING::${syncConfirm.id}`,
          title: `${scope === 'CLIENT' ? 'Customer Meeting' : 'Internal Meeting'}: ${syncConfirm.title}`,
          description: syncConfirm.agenda || syncConfirm.minutesSummary,
          category: scope === 'CLIENT' ? 'Customer Meeting' : 'Weekly Meeting',
          portal: scope === 'CLIENT' ? 'CLIENT' : 'INTERNAL',
          sourceModule: 'Meeting Records',
          sourceRecordId: syncConfirm.id,
          sourceRoute: scope === 'CLIENT' ? '/client-meetings' : '/internal-meetings',
          location: syncConfirm.location,
          assignedPerson: syncConfirm.chairperson,
          startDate: syncConfirm.meetingDate,
          startTime: syncConfirm.meetingTime || '10:00',
          endTime: syncConfirm.meetingTime || '11:00',
          recurrence: 'NONE',
          reminderMinutesBefore: 30,
          status: syncConfirm.status === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: true, actorName: BRAND.supervisorName }
      );
      setSaveBanner({
        state: res.syncStatus === 'SYNCED' ? 'SAVED' : 'FAILED',
        text: res.syncStatus === 'SYNCED' ? `${syncConfirm.title} synced to Google Calendar.` : res.syncError || 'Sync failed.'
      });
      setSyncConfirm(null);
    } catch (err: any) {
      setSaveBanner({ state: 'FAILED', text: err?.message || 'Sync error.' });
    } finally {
      setSyncingCal(false);
    }
  };

  const summaryStats = useMemo(
    () => ({
      total: meetings.length,
      scheduled: meetings.filter(m => m.status === 'SCHEDULED').length,
      completed: meetings.filter(m => m.status === 'COMPLETED').length
    }),
    [meetings]
  );

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            {scope === 'CLIENT' ? 'Client Management · MKS Review Meetings' : 'Internal Nettoyage Station · Company Briefings'}
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            {scope === 'CLIENT' ? 'Client Meeting Records' : 'Internal Meeting Records'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {scope === 'CLIENT'
              ? 'Weekly & monthly customer operational meetings, attendees, minutes, and action items.'
              : 'Internal management coordination, HOD/OE sync meetings, and action tracking.'}
          </p>
        </div>

        <button
          onClick={openAdd}
          className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Meeting Record</span>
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

      <div className="grid grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <p className="text-xs font-semibold text-slate-500">Total Meetings</p>
          <p className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-0.5">{summaryStats.total}</p>
        </div>
        <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200">
          <p className="text-xs font-semibold text-blue-800">Scheduled</p>
          <p className="text-2xl font-black font-mono tabular-nums text-blue-900 mt-0.5">{summaryStats.scheduled}</p>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200">
          <p className="text-xs font-semibold text-emerald-800">Completed</p>
          <p className="text-2xl font-black font-mono tabular-nums text-emerald-900 mt-0.5">{summaryStats.completed}</p>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
        </div>
      ) : meetings.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-2">
          <Users className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">No {scope.toLowerCase()} meeting records logged yet</p>
          <button onClick={openAdd} className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">
            Log Meeting Record
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {meetings.map(m => (
            <div key={m.id} className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-black text-blue-700">{m.meetingId}</span>
                  <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                    m.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-blue-50 text-blue-700 border-blue-200'
                  }`}>
                    {m.status}
                  </span>
                  <h3 className="text-base font-black text-slate-900">{m.title}</h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => setSyncConfirm(m)}
                    className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <CalendarPlus className="w-3.5 h-3.5 text-blue-600" />
                    <span>Sync Calendar</span>
                  </button>
                  <button
                    onClick={() => openEdit(m)}
                    className="px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold"
                  >
                    Edit
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {m.meetingDate} {m.meetingTime} · {m.location} · Chair: {m.chairperson}
              </p>
              {m.attendees && <p className="text-xs text-slate-600"><strong>Attendees:</strong> {m.attendees}</p>}
              {m.minutesSummary && <p className="text-xs text-slate-700 bg-slate-50 p-3 rounded-2xl border border-slate-100">{m.minutesSummary}</p>}
              {m.actionItems && <p className="text-xs text-blue-900 font-semibold">Action Items: {m.actionItems}</p>}
              {m.attachmentUrl && (
                <a href={m.attachmentUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline">
                  <span>{m.attachmentName || 'Meeting Attachment'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-xl w-full p-6 border border-slate-200 shadow-2xl space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">{editing ? `Edit ${editing.meetingId}` : 'Log Meeting Record'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-2 hover:bg-slate-100 rounded-xl"><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Meeting Title *</label>
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold" required />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Date</label>
                <input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Time</label>
                <input type="time" value={meetingTime} onChange={(e) => setMeetingTime(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as any)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                  <option value="SCHEDULED">SCHEDULED</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Location</label>
                <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Chairperson</label>
                <input type="text" value={chairperson} onChange={(e) => setChairperson(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Attendees</label>
              <input type="text" value={attendees} onChange={(e) => setAttendees(e.target.value)} placeholder="e.g. MKS Facilities PIC, MD Joy Hossen, Muhd Sufyan" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Agenda / Discussion Summary</label>
              <textarea rows={3} value={minutesSummary} onChange={(e) => setMinutesSummary(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Action Items</label>
              <input type="text" value={actionItems} onChange={(e) => setActionItems(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <div className="flex items-center gap-2">
              <label className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileUp className="w-3.5 h-3.5" />}
                <span>{uploading ? 'Uploading...' : 'Attach Minutes / Deck'}</span>
                <input type="file" accept=".pdf,.pptx,.docx,.xlsx,.png,.jpg" className="hidden" onChange={handleUpload} />
              </label>
              {attachmentName && <span className="text-xs font-semibold text-blue-700">{attachmentName}</span>}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Meeting</button>
            </div>
          </form>
        </div>
      )}

      {syncConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">Confirm Google Calendar Sync</h3>
            <p className="text-xs text-slate-600">
              Sync <strong>{syncConfirm.title}</strong> ({syncConfirm.meetingDate} {syncConfirm.meetingTime}) to Google Calendar?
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
