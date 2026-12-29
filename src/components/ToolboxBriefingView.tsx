import React, { useEffect, useState } from 'react';
import {
  CalendarPlus,
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  PenTool,
  Plus,
  Users,
  X
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Staff,
  SystemConfig,
  ToolboxBriefingRecord,
  ToolboxParticipant
} from '../types';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { uploadEvidencePhoto } from '../services/fileUploadService';
import { upsertMasterCalendarEvent } from '../services/googleCalendarService';
import SignaturePad from './SignaturePad';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { getSystemToday, getCurrentTimeKL } from '../utils/timezone';
import { auth } from '../lib/firebase';

export default function ToolboxBriefingView() {
  const [records, setRecords] = useState<ToolboxBriefingRecord[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ToolboxBriefingRecord | null>(null);
  const [topic, setTopic] = useState('');
  const [briefingDate, setBriefingDate] = useState(() => getSystemToday());
  const [briefingTime, setBriefingTime] = useState(() => getCurrentTimeKL());
  const [location, setLocation] = useState('MKS Cleaning Store / Assembly Area');
  const [trainer, setTrainer] = useState<string>(BRAND.supervisorName);
  const [summaryPoints, setSummaryPoints] = useState('');
  const [participants, setParticipants] = useState<ToolboxParticipant[]>([]);
  const [photos, setPhotos] = useState<string[]>([]);
  const [status, setStatus] = useState<'SCHEDULED' | 'COMPLETED'>('COMPLETED');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [signingStaffId, setSigningStaffId] = useState<string | null>(null);
  const [tempSignature, setTempSignature] = useState('');

  const [syncConfirm, setSyncConfirm] = useState<ToolboxBriefingRecord | null>(null);
  const [syncingCal, setSyncingCal] = useState(false);

  useEffect(() => {
    const uCfg = subscribeToConfig(setConfig);
    const uStaff = subscribeToCollection('staff', (d) => {
      setStaffList((d as Staff[]).filter(s => !s.isArchived && s.isActive !== false && s.status !== 'RESIGNED' && s.status !== 'TRANSFERRED'));
    });
    const uTbx = subscribeToCollection('toolboxBriefings', (d) => {
      setRecords(
        (d as ToolboxBriefingRecord[])
          .filter(t => !t.isArchived)
          .sort((a, b) => (b.briefingDate || '').localeCompare(a.briefingDate || ''))
      );
      setLoading(false);
    });
    return () => {
      uCfg();
      uStaff();
      uTbx();
    };
  }, []);

  const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;

  const openAdd = () => {
    setEditing(null);
    setTopic('');
    setBriefingDate(getSystemToday());
    setBriefingTime('08:00');
    setLocation('MKS Instruments Site Assembly');
    setTrainer(actor);
    setSummaryPoints('');
    setParticipants(
      staffList.map(s => ({
        staffId: s.id,
        employeeId: s.employeeId || '',
        name: s.name,
        present: !s.isBuffer,
        signed: false,
        signatureDataUrl: ''
      }))
    );
    setPhotos([]);
    setStatus('COMPLETED');
    setShowModal(true);
  };

  const openEdit = (t: ToolboxBriefingRecord) => {
    setEditing(t);
    setTopic(t.topic);
    setBriefingDate(t.briefingDate);
    setBriefingTime(t.briefingTime || '08:00');
    setLocation(t.location);
    setTrainer(t.trainer);
    setSummaryPoints(t.summaryPoints || '');
    setParticipants(t.participants || []);
    setPhotos(t.evidencePhotoUrls || []);
    setStatus(t.status);
    setShowModal(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const res = await uploadEvidencePhoto(file);
      setPhotos(prev => [...prev, res.url]);
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Photo upload failed.' });
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const toggleParticipantPresent = (staffId: string) => {
    setParticipants(prev =>
      prev.map(p => (p.staffId === staffId ? { ...p, present: !p.present } : p))
    );
  };

  const handleSaveParticipantSignature = () => {
    if (!signingStaffId || !tempSignature) return;
    setParticipants(prev =>
      prev.map(p =>
        p.staffId === signingStaffId
          ? { ...p, present: true, signed: true, signatureDataUrl: tempSignature }
          : p
      )
    );
    setSigningStaffId(null);
    setTempSignature('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;
    const id = editing?.id || `TBX_${Date.now()}`;
    const code = editing?.briefingId || `TBX-${briefingDate.slice(0, 4)}-${String(records.length + 1).padStart(4, '0')}`;

    setBanner({ state: 'SAVING', text: `Saving Toolbox Briefing ${code}...` });
    try {
      await saveDocumentVerified(
        'toolboxBriefings',
        id,
        {
          id,
          briefingId: code,
          briefingDate,
          briefingTime,
          topic: topic.trim(),
          location: location.trim(),
          trainer: trainer.trim() || actor,
          summaryPoints: summaryPoints.trim(),
          participants,
          evidencePhotoUrls: photos,
          sharedToGroup: Boolean(editing?.sharedToGroup),
          status,
          businessDate: briefingDate,
          isArchived: false,
          createdBy: editing?.createdBy || actor,
          createdAt: editing?.createdAt || serverTimestamp()
        },
        {
          module: 'Weekly Toolbox Briefing',
          action: editing ? 'UPDATE' : 'CREATE',
          user: actor,
          details: `${code}: ${topic.trim()} (${briefingDate})`
        }
      );

      await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `TOOLBOX::${id}`,
          title: `Toolbox Briefing: ${topic.trim()}`,
          description: `Trainer: ${trainer.trim() || actor} · Attendees: ${participants.filter(p => p.present).length}`,
          category: 'Toolbox Briefing',
          portal: 'SUPERVISOR',
          sourceModule: 'Toolbox Briefing',
          sourceRecordId: id,
          sourceRoute: '/toolbox-briefing',
          location: location.trim(),
          assignedPerson: trainer.trim() || actor,
          startDate: briefingDate,
          startTime: briefingTime || '08:00',
          endTime: briefingTime || '08:30',
          recurrence: 'WEEKLY',
          reminderMinutesBefore: 30,
          status: status === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: false, actorName: actor }
      ).catch(() => {});

      setShowModal(false);
      setBanner({ state: 'SAVED', text: `Toolbox Briefing ${code} saved.` });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Could not save briefing.' });
    }
  };

  const handleExportPdf = (tbx: ToolboxBriefingRecord) => {
    const doc = new jsPDF('p', 'mm', 'a4');
    const logo = getNettoyageLogo();
    if (logo) {
      try {
        doc.addImage(logo, 'PNG', 14, 10, 40, 11);
      } catch {
        // Skip logo on error
      }
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('NETTOYAGE STATION — WEEKLY TOOLBOX BRIEFING RECORD', 58, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Ref: ${tbx.briefingId}  |  Date: ${tbx.briefingDate} ${tbx.briefingTime}  |  Trainer: ${tbx.trainer}`, 58, 22);
    doc.text(`Topic: ${tbx.topic}`, 14, 30);
    if (tbx.summaryPoints) doc.text(`Summary: ${tbx.summaryPoints}`, 14, 36);

    autoTable(doc, {
      startY: tbx.summaryPoints ? 42 : 36,
      head: [['No.', 'Cleaner Name', 'Employee ID', 'Attendance', 'Sign Status']],
      body: (tbx.participants || []).map((p, idx) => [
        idx + 1,
        p.name,
        p.employeeId || '-',
        p.present ? 'PRESENT' : 'ABSENT',
        p.signed ? 'SIGNED' : 'PENDING'
      ]),
      styles: { fontSize: 8.5, cellPadding: 2.5 },
      headStyles: { fillColor: [11, 64, 104], textColor: 255 }
    });
    doc.save(`Toolbox_Briefing_${tbx.briefingId}_${tbx.briefingDate}.pdf`);
  };

  const handleShareWhatsApp = (tbx: ToolboxBriefingRecord) => {
    const presentCount = (tbx.participants || []).filter(p => p.present).length;
    const msg = [
      `*NETTOYAGE STATION — TOOLBOX BRIEFING*`,
      `Ref: ${tbx.briefingId}`,
      `Date: ${tbx.briefingDate} (${tbx.briefingTime})`,
      `Topic: ${tbx.topic}`,
      `Trainer: ${tbx.trainer}`,
      `Attendance: ${presentCount}/${tbx.participants?.length || 0} Cleaners Present`,
      tbx.evidencePhotoUrls?.[0] ? `Photo Proof: ${tbx.evidencePhotoUrls[0]}` : null
    ]
      .filter(Boolean)
      .join('\n');
    navigator.clipboard?.writeText(msg).catch(() => {});
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  const handleConfirmCalendarSync = async () => {
    if (!syncConfirm) return;
    setSyncingCal(true);
    try {
      const res = await upsertMasterCalendarEvent(
        {
          uniqueRecordKey: `TOOLBOX::${syncConfirm.id}`,
          title: `Toolbox Briefing: ${syncConfirm.topic}`,
          description: `Ref: ${syncConfirm.briefingId} · Trainer: ${syncConfirm.trainer}`,
          category: 'Toolbox Briefing',
          portal: 'SUPERVISOR',
          sourceModule: 'Toolbox Briefing',
          sourceRecordId: syncConfirm.id,
          sourceRoute: '/toolbox-briefing',
          location: syncConfirm.location,
          assignedPerson: syncConfirm.trainer,
          startDate: syncConfirm.briefingDate,
          startTime: syncConfirm.briefingTime || '08:00',
          endTime: syncConfirm.briefingTime || '08:30',
          recurrence: 'WEEKLY',
          reminderMinutesBefore: 30,
          status: syncConfirm.status === 'COMPLETED' ? 'COMPLETED' : 'SCHEDULED'
        },
        { syncNowToGoogle: true, actorName: actor }
      );
      setBanner({
        state: res.syncStatus === 'SYNCED' ? 'SAVED' : 'FAILED',
        text: res.syncStatus === 'SYNCED' ? `${syncConfirm.briefingId} synced to Google Calendar.` : res.syncError || 'Sync failed.'
      });
      setSyncConfirm(null);
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Sync error.' });
    } finally {
      setSyncingCal(false);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            Supervisor Portal · Weekly Responsibility #1
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            Weekly Toolbox Briefing & Signatures
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Conduct weekly safety/SOP toolbox talks, capture cleaner signatures & photo proof, and generate briefing PDFs.
          </p>
        </div>

        <button
          onClick={openAdd}
          className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Record Toolbox Briefing</span>
        </button>
      </header>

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
          <Users className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">No weekly toolbox briefings logged yet</p>
          <button onClick={openAdd} className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">
            Log First Toolbox Briefing
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {records.map(t => {
            const present = (t.participants || []).filter(p => p.present).length;
            const signed = (t.participants || []).filter(p => p.signed).length;
            return (
              <div key={t.id} className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-2">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-black text-blue-700">{t.briefingId}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                      {t.status}
                    </span>
                    <h3 className="text-base font-black text-slate-900">{t.topic}</h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button onClick={() => handleExportPdf(t)} className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold flex items-center gap-1">
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                    <button onClick={() => handleShareWhatsApp(t)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1">
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Group</span>
                    </button>
                    <button onClick={() => setSyncConfirm(t)} className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold flex items-center gap-1">
                      <CalendarPlus className="w-3.5 h-3.5 text-blue-600" />
                      <span>Sync Calendar</span>
                    </button>
                    <button onClick={() => openEdit(t)} className="px-3 py-1.5 bg-slate-900 text-white rounded-xl text-xs font-bold">
                      Edit
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-500 font-mono tabular-nums">
                  {t.briefingDate} {t.briefingTime} · {t.location} · Trainer: {t.trainer} · Attendance: {present}/{t.participants?.length || 0} ({signed} signed)
                </p>
                {t.summaryPoints && <p className="text-xs text-slate-700">{t.summaryPoints}</p>}
                {t.evidencePhotoUrls && t.evidencePhotoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {t.evidencePhotoUrls.map((url, idx) => (
                      <a key={idx} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold">
                        <span>Briefing Photo #{idx + 1}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-2xl w-full p-6 border border-slate-200 shadow-2xl space-y-4 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black text-slate-900">{editing ? `Edit ${editing.briefingId}` : 'Weekly Toolbox Briefing'}</h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Briefing Topic *</label>
              <input type="text" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Chemical Dilution Safety & Wet Floor Sign SOP" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold" required />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <input type="date" value={briefingDate} onChange={(e) => setBriefingDate(e.target.value)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              <input type="time" value={briefingTime} onChange={(e) => setBriefingTime(e.target.value)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              <input type="text" value={trainer} onChange={(e) => setTrainer(e.target.value)} placeholder="Trainer" className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
              <select value={status} onChange={(e) => setStatus(e.target.value as any)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                <option value="COMPLETED">COMPLETED</option>
                <option value="SCHEDULED">SCHEDULED</option>
              </select>
            </div>

            <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            <textarea rows={2} value={summaryPoints} onChange={(e) => setSummaryPoints(e.target.value)} placeholder="Key safety / customer reminders discussed..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />

            <div className="flex flex-wrap items-center gap-2">
              <label className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                <span>{uploadingPhoto ? 'Uploading...' : 'Upload Briefing Photo'}</span>
                <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoUpload} />
              </label>
              <span className="text-xs text-slate-500">{photos.length} photo(s)</span>
            </div>

            {/* Participant Attendance & Signature List */}
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">Cleaner Attendance & Signatures</h4>
              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                {participants.map(p => (
                  <div key={p.staffId} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                      <input type="checkbox" checked={p.present} onChange={() => toggleParticipantPresent(p.staffId)} />
                      <span>{p.name}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setSigningStaffId(p.staffId);
                        setTempSignature(p.signatureDataUrl || '');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 ${
                        p.signed ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      <PenTool className="w-3 h-3" />
                      <span>{p.signed ? 'Signed ✓' : 'Sign'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {signingStaffId && (
              <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-3">
                <p className="text-xs font-black text-slate-900">
                  Signature for {participants.find(p => p.staffId === signingStaffId)?.name}
                </p>
                <SignaturePad onSave={setTempSignature} />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setSigningStaffId(null)} className="px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold">Cancel</button>
                  <button type="button" onClick={handleSaveParticipantSignature} className="px-3 py-1.5 bg-[#0B4068] text-white rounded-lg text-xs font-bold">Apply Signature</button>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Briefing</button>
            </div>
          </form>
        </div>
      )}

      {syncConfirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <h3 className="text-base font-black text-slate-900">Confirm Google Calendar Sync</h3>
            <p className="text-xs text-slate-600">
              Sync <strong>{syncConfirm.topic}</strong> ({syncConfirm.briefingDate} {syncConfirm.briefingTime}) to Google Calendar?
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
