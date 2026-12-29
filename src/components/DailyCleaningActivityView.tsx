import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Plus,
  Search,
  X
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  CleaningActivityRecord,
  CleaningActivityStatus,
  Staff,
  SystemConfig
} from '../types';
import { AreaItem, TaskTemplate } from '../types/taskMaster';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { buildFacilityAreaCatalog } from '../services/areaInspectionService';
import { uploadEvidencePhoto } from '../services/fileUploadService';
import { BRAND, getNettoyageLogo } from '../constants/brand';
import { getSystemToday, getCurrentTimeKL } from '../utils/timezone';
import { auth } from '../lib/firebase';

export default function DailyCleaningActivityView({ clientReadOnly = false }: { clientReadOnly?: boolean }) {
  const [activities, setActivities] = useState<CleaningActivityRecord[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [operationalAreas, setOperationalAreas] = useState<AreaItem[]>([]);
  const [taskTemplates, setTaskTemplates] = useState<TaskTemplate[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);

  const [selectedDate, setSelectedDate] = useState(() => getSystemToday());
  const [statusFilter, setStatusFilter] = useState<'ALL' | CleaningActivityStatus>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<CleaningActivityRecord | null>(null);
  const [formStaffId, setFormStaffId] = useState('');
  const [formArea, setFormArea] = useState('');
  const [formTaskName, setFormTaskName] = useState('');
  const [formTime, setFormTime] = useState(() => getCurrentTimeKL());
  const [formStatus, setFormStatus] = useState<CleaningActivityStatus>('COMPLETED');
  const [formRemarks, setFormRemarks] = useState('');
  const [formPhotos, setFormPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  useEffect(() => {
    const uCfg = subscribeToConfig(setConfig);
    const uStaff = subscribeToCollection('staff', (d) => {
      setStaffList((d as Staff[]).filter(s => !s.isArchived && s.isActive !== false));
    });
    const uAreas = subscribeToCollection('operationalAreas', (d) => setOperationalAreas(d as AreaItem[]));
    const uTpl = subscribeToCollection('taskTemplates', (d) => setTaskTemplates(d as TaskTemplate[]));
    const uAct = subscribeToCollection('cleaningActivities', (d) => {
      setActivities((d as CleaningActivityRecord[]).filter(a => !a.isArchived));
      setLoading(false);
    });
    return () => {
      uCfg();
      uStaff();
      uAreas();
      uTpl();
      uAct();
    };
  }, []);

  const areasCatalog = useMemo(
    () => buildFacilityAreaCatalog(operationalAreas, config),
    [operationalAreas, config]
  );

  const dayActivities = useMemo(() => {
    return activities
      .filter(a => a.businessDate === selectedDate)
      .sort((a, b) => (b.activityTime || '').localeCompare(a.activityTime || ''));
  }, [activities, selectedDate]);

  const metrics = useMemo(() => ({
    total: dayActivities.length,
    completed: dayActivities.filter(a => a.status === 'COMPLETED').length,
    pending: dayActivities.filter(a => a.status === 'PENDING').length,
    incomplete: dayActivities.filter(a => a.status === 'INCOMPLETE').length
  }), [dayActivities]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return dayActivities.filter(a => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (q && !`${a.employeeName} ${a.areaName} ${a.taskName} ${a.remarks || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [dayActivities, statusFilter, searchTerm]);

  const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;

  const openAddModal = () => {
    setEditing(null);
    setFormStaffId(staffList[0]?.id || '');
    setFormArea(areasCatalog[0]?.name || '');
    setFormTaskName('');
    setFormTime(getCurrentTimeKL());
    setFormStatus('COMPLETED');
    setFormRemarks('');
    setFormPhotos([]);
    setShowModal(true);
  };

  const openEditModal = (a: CleaningActivityRecord) => {
    setEditing(a);
    setFormStaffId(a.staffId || '');
    setFormArea(a.areaName);
    setFormTaskName(a.taskName);
    setFormTime(a.activityTime || getCurrentTimeKL());
    setFormStatus(a.status);
    setFormRemarks(a.remarks || '');
    setFormPhotos(a.photoUrls || []);
    setShowModal(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadEvidencePhoto(file);
      setFormPhotos(prev => [...prev, uploaded.url]);
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Photo upload failed.' });
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formArea.trim() || !formTaskName.trim()) return;
    const stf = staffList.find(s => s.id === formStaffId);
    const id = editing?.id || `ACT_${Date.now()}`;
    const actCode = editing?.activityId || `DCA-${selectedDate.replace(/-/g, '')}-${String(dayActivities.length + 1).padStart(3, '0')}`;

    setBanner({ state: 'SAVING', text: `Saving activity ${actCode}...` });
    try {
      await saveDocumentVerified(
        'cleaningActivities',
        id,
        {
          id,
          activityId: actCode,
          businessDate: selectedDate,
          activityTime: formTime,
          staffId: stf?.id || '',
          employeeId: stf?.employeeId || '',
          employeeName: stf?.name || 'Site Team',
          areaName: formArea.trim(),
          taskName: formTaskName.trim(),
          status: formStatus,
          photoUrls: formPhotos,
          remarks: formRemarks.trim(),
          verifiedBy: actor,
          isArchived: false,
          createdBy: editing?.createdBy || actor,
          createdAt: editing?.createdAt || serverTimestamp()
        },
        {
          module: 'Daily Cleaning Activity',
          action: editing ? 'UPDATE' : 'CREATE',
          user: actor,
          details: `${actCode}: ${formArea.trim()} — ${formTaskName.trim()} (${formStatus})`
        }
      );
      setShowModal(false);
      setBanner({ state: 'SAVED', text: `Activity ${actCode} saved.` });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Could not save activity.' });
    }
  };

  const handleExportPdf = () => {
    const doc = new jsPDF('p', 'mm', 'a4');
    const logo = getNettoyageLogo();
    if (logo) {
      try {
        doc.addImage(logo, 'PNG', 14, 10, 40, 11);
      } catch {
        // Ignore logo error
      }
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('NETTOYAGE STATION — DAILY CLEANING ACTIVITY REPORT', 58, 16);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Site: MKS Instruments, Batu Kawan  |  Date: ${selectedDate}  |  Supervisor: ${actor}`, 58, 22);

    autoTable(doc, {
      startY: 28,
      head: [['Time', 'Cleaner', 'Area / Location', 'Cleaning Activity', 'Status', 'Evidence / Remarks']],
      body: filtered.map(a => [
        a.activityTime || '-',
        a.employeeName,
        a.areaName,
        a.taskName,
        a.status,
        `${a.photoUrls?.length ? `${a.photoUrls.length} Photo(s)` : 'No photo'}${a.remarks ? ` · ${a.remarks}` : ''}`
      ]),
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [11, 64, 104], textColor: 255 }
    });
    doc.save(`MKS_Daily_Cleaning_Activity_${selectedDate}.pdf`);
  };

  const handleShareWhatsApp = () => {
    const lines = [
      `*NETTOYAGE STATION — DAILY CLEANING ACTIVITY*`,
      `Site: MKS Instruments, Batu Kawan`,
      `Date: ${selectedDate}`,
      `Completed: ${metrics.completed}/${metrics.total} | Pending: ${metrics.pending}`,
      '',
      ...filtered.map((a, idx) => `${idx + 1}. [${a.status}] ${a.areaName} — ${a.taskName} (${a.employeeName})${a.photoUrls?.[0] ? `\n   Proof: ${a.photoUrls[0]}` : ''}`)
    ];
    const msg = lines.join('\n');
    navigator.clipboard?.writeText(msg).catch(() => {});
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            {clientReadOnly ? 'Client Portal · Transparent Daily Service Log' : 'Supervisor Portal · Daily Responsibility #4'}
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            Daily Cleaning Activity & Photo Evidence
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Verified cleaner activities linked to Area Master & Task Master with completion proof photos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800"
          />
          <button
            onClick={handleExportPdf}
            className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF Report</span>
          </button>
          {!clientReadOnly && (
            <>
              <button
                onClick={handleShareWhatsApp}
                className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </button>
              <button
                onClick={openAddModal}
                className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Log Activity</span>
              </button>
            </>
          )}
        </div>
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

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-slate-200">
          <p className="text-xs font-semibold text-slate-500">Logged Today</p>
          <p className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-0.5">{metrics.total}</p>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
          <p className="text-xs font-semibold text-emerald-800">Completed</p>
          <p className="text-2xl font-black font-mono tabular-nums text-emerald-900 mt-0.5">{metrics.completed}</p>
        </div>
        <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200">
          <p className="text-xs font-semibold text-amber-800">Pending</p>
          <p className="text-2xl font-black font-mono tabular-nums text-amber-900 mt-0.5">{metrics.pending}</p>
        </div>
        <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200">
          <p className="text-xs font-semibold text-rose-700">Incomplete</p>
          <p className="text-2xl font-black font-mono tabular-nums text-rose-800 mt-0.5">{metrics.incomplete}</p>
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search cleaner, area, or cleaning task..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
          />
        </div>
        <div className="flex gap-1.5">
          {(['ALL', 'COMPLETED', 'PENDING', 'INCOMPLETE'] as const).map(st => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-2 rounded-xl text-xs font-bold ${
                statusFilter === st ? 'bg-[#0B4068] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-2">
          <CheckCircle2 className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">No cleaning activity records for {selectedDate}</p>
          {!clientReadOnly && (
            <button onClick={openAddModal} className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">
              Log Daily Activity
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(a => (
            <div key={a.id} className="bg-white rounded-2xl p-4 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-black text-blue-700">{a.activityTime || '--:--'}</span>
                  <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                    a.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                    a.status === 'PENDING' ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}>
                    {a.status}
                  </span>
                  <h4 className="text-sm font-black text-slate-900">{a.areaName}</h4>
                </div>
                <p className="text-xs font-semibold text-slate-800">{a.taskName}</p>
                <p className="text-xs text-slate-500">
                  Cleaner: <strong className="text-slate-700">{a.employeeName}</strong>
                  {a.remarks ? ` · ${a.remarks}` : ''}
                </p>
                {a.photoUrls && a.photoUrls.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {a.photoUrls.map((url, idx) => (
                      <a key={idx} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded-lg text-[11px] font-bold">
                        <span>Photo #{idx + 1}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {!clientReadOnly && (
                <button onClick={() => openEditModal(a)} className="px-3.5 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold shrink-0">
                  Update / Photo
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-lg w-full p-6 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">{editing ? 'Update Cleaning Activity' : 'Log Daily Cleaning Activity'}</h3>
              <button type="button" onClick={() => setShowModal(false)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Cleaner *</label>
                <select value={formStaffId} onChange={(e) => setFormStaffId(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold">
                  {staffList.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Area (Area Master) *</label>
                <select value={formArea} onChange={(e) => setFormArea(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold">
                  {areasCatalog.map(a => <option key={a.key} value={a.name}>{a.name}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Cleaning Task / Activity *</label>
              <input
                type="text"
                list="task-master-suggestions"
                value={formTaskName}
                onChange={(e) => setFormTaskName(e.target.value)}
                placeholder="Select or describe task performed..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
                required
              />
              <datalist id="task-master-suggestions">
                {taskTemplates.slice(0, 40).map(t => (
                  <option key={t.id} value={t.name} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Status</label>
                <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as CleaningActivityStatus)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="PENDING">PENDING</option>
                  <option value="INCOMPLETE">INCOMPLETE</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Completion Time</label>
                <input type="time" value={formTime} onChange={(e) => setFormTime(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Photo Evidence</label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                  {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                  <span>{uploadingPhoto ? 'Uploading...' : 'Capture / Upload Photo'}</span>
                  <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoUpload} />
                </label>
                <span className="text-[11px] text-slate-500">{formPhotos.length} photo(s) attached</span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Remarks</label>
              <input type="text" value={formRemarks} onChange={(e) => setFormRemarks(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Activity</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
