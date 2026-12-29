import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageCircle,
  Search,
  Sparkles,
  UserCheck,
  X
} from 'lucide-react';
import {
  GroomingCheckRecord,
  GroomingStatus,
  Staff,
  SystemConfig
} from '../types';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { uploadEvidencePhoto } from '../services/fileUploadService';
import { BRAND } from '../constants/brand';
import { getSystemToday } from '../utils/timezone';
import { auth } from '../lib/firebase';

export default function GroomingCheckView() {
  const [checks, setChecks] = useState<GroomingCheckRecord[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [selectedDate, setSelectedDate] = useState(() => getSystemToday());
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'PENDING' | 'NEEDS_IMPROVEMENT'>('ALL');
  const [loading, setLoading] = useState(true);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  // Modal for photo + detailed checklist
  const [modalStaff, setModalStaff] = useState<Staff | null>(null);
  const [mStatus, setMStatus] = useState<GroomingStatus>('PASS');
  const [mUniform, setMUniform] = useState(true);
  const [mIdCard, setMIdCard] = useState(true);
  const [mShoes, setMShoes] = useState(true);
  const [mHair, setMHair] = useState(true);
  const [mPhotoUrl, setMPhotoUrl] = useState('');
  const [mRemarks, setMRemarks] = useState('');

  useEffect(() => {
    const uCfg = subscribeToConfig(setConfig);
    const uStaff = subscribeToCollection('staff', (d) => {
      setStaffList(
        (d as Staff[]).filter(s => !s.isArchived && s.isActive !== false && s.status !== 'RESIGNED' && s.status !== 'TRANSFERRED')
      );
    });
    const uChecks = subscribeToCollection('groomingChecks', (d) => {
      setChecks((d as GroomingCheckRecord[]).filter(c => !c.isArchived));
      setLoading(false);
    });
    return () => {
      uCfg();
      uStaff();
      uChecks();
    };
  }, []);

  const dayMap = useMemo(() => {
    const map = new Map<string, GroomingCheckRecord>();
    checks
      .filter(c => c.businessDate === selectedDate)
      .forEach(c => map.set(c.staffId, c));
    return map;
  }, [checks, selectedDate]);

  // Count how many days each worker needed improvement historically
  const improvementCountMap = useMemo(() => {
    const map = new Map<string, number>();
    checks
      .filter(c => c.status === 'NEEDS_IMPROVEMENT' || c.status === 'FAIL')
      .forEach(c => map.set(c.staffId, (map.get(c.staffId) || 0) + 1));
    return map;
  }, [checks]);

  const metrics = useMemo(() => {
    const total = staffList.length;
    let checked = 0;
    let passed = 0;
    let needsImp = 0;
    staffList.forEach(s => {
      const rec = dayMap.get(s.id);
      if (rec) {
        checked++;
        if (rec.status === 'PASS') passed++;
        else needsImp++;
      }
    });
    return { total, checked, pending: Math.max(0, total - checked), passed, needsImp };
  }, [staffList, dayMap]);

  const filteredStaff = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return staffList.filter(s => {
      const rec = dayMap.get(s.id);
      if (filterMode === 'PENDING' && rec) return false;
      if (filterMode === 'NEEDS_IMPROVEMENT' && (!rec || rec.status === 'PASS') && (improvementCountMap.get(s.id) || 0) === 0) {
        return false;
      }
      if (q && !`${s.name} ${s.employeeId || ''} ${s.standardArea || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [staffList, dayMap, filterMode, searchTerm, improvementCountMap]);

  const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;

  const handleQuickPass = async (s: Staff) => {
    const existing = dayMap.get(s.id);
    const docId = existing?.id || `GRM_${selectedDate}_${s.id}`;
    setBanner({ state: 'SAVING', text: `Saving grooming check for ${s.name}...` });
    try {
      await saveDocumentVerified(
        'groomingChecks',
        docId,
        {
          id: docId,
          businessDate: selectedDate,
          staffId: s.id,
          employeeId: s.employeeId || '',
          employeeName: s.name,
          status: 'PASS',
          checklist: {
            uniformClean: true,
            idCardVisible: true,
            ppeProperShoes: true,
            neatHairAndHygiene: true
          },
          photoUrl: existing?.photoUrl || '',
          sharedToGroup: Boolean(existing?.sharedToGroup),
          remarks: existing?.remarks || 'Uniform, ID card & PPE verified neat.',
          checkedBy: actor,
          isArchived: false,
          createdBy: existing?.createdBy || actor,
          createdAt: existing?.createdAt || serverTimestamp()
        },
        { module: 'Daily Grooming Check', action: 'CHECK', user: actor, details: `${s.name} — PASS (${selectedDate})` }
      );
      setBanner({ state: 'SAVED', text: `${s.name} marked PASS for ${selectedDate}.` });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Failed to save grooming record.' });
    }
  };

  const handleQuickPhotoUpload = async (s: Staff, file: File) => {
    setUploadingId(s.id);
    try {
      const uploaded = await uploadEvidencePhoto(file);
      const existing = dayMap.get(s.id);
      const docId = existing?.id || `GRM_${selectedDate}_${s.id}`;
      await saveDocumentVerified(
        'groomingChecks',
        docId,
        {
          id: docId,
          businessDate: selectedDate,
          staffId: s.id,
          employeeId: s.employeeId || '',
          employeeName: s.name,
          status: existing?.status || 'PASS',
          checklist: existing?.checklist || {
            uniformClean: true,
            idCardVisible: true,
            ppeProperShoes: true,
            neatHairAndHygiene: true
          },
          photoUrl: uploaded.url,
          sharedToGroup: Boolean(existing?.sharedToGroup),
          remarks: existing?.remarks || 'Grooming photo captured.',
          checkedBy: actor,
          isArchived: false,
          createdBy: existing?.createdBy || actor,
          createdAt: existing?.createdAt || serverTimestamp()
        },
        { module: 'Daily Grooming Check', action: 'UPDATE', user: actor, details: `Photo uploaded for ${s.name}` }
      );
      setBanner({ state: 'SAVED', text: `Grooming photo uploaded for ${s.name}.` });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Photo upload failed.' });
    } finally {
      setUploadingId(null);
    }
  };

  const openModal = (s: Staff) => {
    const rec = dayMap.get(s.id);
    setModalStaff(s);
    setMStatus(rec?.status || 'PASS');
    setMUniform(rec?.checklist?.uniformClean ?? true);
    setMIdCard(rec?.checklist?.idCardVisible ?? true);
    setMShoes(rec?.checklist?.ppeProperShoes ?? true);
    setMHair(rec?.checklist?.neatHairAndHygiene ?? true);
    setMPhotoUrl(rec?.photoUrl || '');
    setMRemarks(rec?.remarks || '');
  };

  const handleModalSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalStaff) return;
    const existing = dayMap.get(modalStaff.id);
    const docId = existing?.id || `GRM_${selectedDate}_${modalStaff.id}`;
    setBanner({ state: 'SAVING', text: `Saving grooming details for ${modalStaff.name}...` });
    try {
      await saveDocumentVerified(
        'groomingChecks',
        docId,
        {
          id: docId,
          businessDate: selectedDate,
          staffId: modalStaff.id,
          employeeId: modalStaff.employeeId || '',
          employeeName: modalStaff.name,
          status: mStatus,
          checklist: {
            uniformClean: mUniform,
            idCardVisible: mIdCard,
            ppeProperShoes: mShoes,
            neatHairAndHygiene: mHair
          },
          photoUrl: mPhotoUrl,
          sharedToGroup: Boolean(existing?.sharedToGroup),
          remarks: mRemarks.trim(),
          checkedBy: actor,
          isArchived: false,
          createdBy: existing?.createdBy || actor,
          createdAt: existing?.createdAt || serverTimestamp()
        },
        { module: 'Daily Grooming Check', action: 'UPDATE', user: actor, details: `${modalStaff.name}: ${mStatus}` }
      );
      setModalStaff(null);
      setBanner({ state: 'SAVED', text: `Updated grooming check for ${modalStaff.name}.` });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Failed to update grooming check.' });
    }
  };

  const handleShareGroupWhatsApp = async () => {
    const dayChecks = staffList.map(s => ({ staff: s, rec: dayMap.get(s.id) }));
    const lines = [
      `*NETTOYAGE STATION — DAILY GROOMING CHECK*`,
      `Site: MKS Instruments, Batu Kawan`,
      `Date: ${selectedDate}`,
      `Checked: ${metrics.checked}/${metrics.total} | Pass: ${metrics.passed} | Needs Improvement: ${metrics.needsImp}`,
      '',
      ...dayChecks.map((row, idx) => {
        const st = row.rec?.status || 'PENDING';
        const photoPart = row.rec?.photoUrl ? `\n   Photo: ${row.rec.photoUrl}` : '';
        const remPart = row.rec?.remarks ? ` (${row.rec.remarks})` : '';
        return `${idx + 1}. ${row.staff.name} — *${st}*${remPart}${photoPart}`;
      }),
      '',
      `Checked by: ${actor}`
    ];

    // Mark records as sharedToGroup
    for (const row of dayChecks) {
      if (row.rec && !row.rec.sharedToGroup) {
        saveDocumentVerified('groomingChecks', row.rec.id, { ...row.rec, sharedToGroup: true }, {
          module: 'Daily Grooming Check',
          action: 'UPDATE',
          user: actor,
          details: `Shared grooming check to group for ${row.staff.name}`
        }).catch(() => {});
      }
    }

    const text = lines.join('\n');
    navigator.clipboard?.writeText(text).catch(() => {});
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            Supervisor Portal · Daily Responsibility #1
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            Daily Cleaner Grooming Check
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Inspect uniform, ID card, PPE shoes, and hygiene; capture grooming photos and share daily proof to WhatsApp group.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
            className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold text-slate-800"
          />
          <button
            onClick={handleShareGroupWhatsApp}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Share Grooming & Photos to Group</span>
          </button>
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
          <p className="text-xs font-semibold text-slate-500">Active Cleaners</p>
          <p className="text-2xl font-black font-mono tabular-nums text-slate-900 mt-0.5">{metrics.total}</p>
        </div>
        <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200">
          <p className="text-xs font-semibold text-emerald-800">Passed Grooming</p>
          <p className="text-2xl font-black font-mono tabular-nums text-emerald-900 mt-0.5">{metrics.passed}</p>
        </div>
        <div className={`p-4 rounded-2xl border ${metrics.pending > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200'}`}>
          <p className="text-xs font-semibold text-amber-800">Pending Today</p>
          <p className="text-2xl font-black font-mono tabular-nums text-amber-900 mt-0.5">{metrics.pending}</p>
        </div>
        <div className={`p-4 rounded-2xl border ${metrics.needsImp > 0 ? 'bg-rose-50 border-rose-200' : 'bg-white border-slate-200'}`}>
          <p className="text-xs font-semibold text-rose-700">Needs Improvement</p>
          <p className="text-2xl font-black font-mono tabular-nums text-rose-800 mt-0.5">{metrics.needsImp}</p>
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search cleaner name, employee ID, or area..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold"
          />
        </div>
        <div className="flex gap-1.5">
          {[
            { id: 'ALL', label: 'All Staff' },
            { id: 'PENDING', label: `Unchecked (${metrics.pending})` },
            { id: 'NEEDS_IMPROVEMENT', label: 'Improvement Watchlist' }
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setFilterMode(f.id as any)}
              className={`px-3 py-2 rounded-xl text-xs font-bold ${
                filterMode === f.id ? 'bg-[#0B4068] text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
        </div>
      ) : (
        <div className="space-y-3">
          {filteredStaff.map(s => {
            const rec = dayMap.get(s.id);
            const pastWarnings = improvementCountMap.get(s.id) || 0;
            return (
              <div key={s.id} className="bg-white rounded-2xl p-4 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-sm font-black text-slate-900">{s.name}</h4>
                    {s.employeeId && <span className="font-mono text-[11px] font-bold text-slate-400">{s.employeeId}</span>}
                    {rec ? (
                      <span className={`px-2 py-0.5 rounded-lg border text-[11px] font-bold ${
                        rec.status === 'PASS'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}>
                        {rec.status.replace('_', ' ')}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                        PENDING CHECK
                      </span>
                    )}
                    {pastWarnings > 0 && (
                      <span className="px-2 py-0.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                        History Flagged: {pastWarnings}x
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Area: {s.standardArea || 'General Operations'}
                    {rec?.remarks ? ` · ${rec.remarks}` : ''}
                  </p>
                  {rec?.photoUrl && (
                    <a
                      href={rec.photoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                    >
                      <span>View Grooming Photo</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleQuickPass(s)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                      rec?.status === 'PASS'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-600 hover:text-white'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{rec?.status === 'PASS' ? 'Pass ✓' : 'Mark Pass'}</span>
                  </button>

                  <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5">
                    {uploadingId === s.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                    <span>{rec?.photoUrl ? 'Retake Photo' : 'Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleQuickPhotoUpload(s, f);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  <button
                    onClick={() => openModal(s)}
                    className="px-3 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
                  >
                    Details / Note
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalStaff && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleModalSave} className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900">Grooming Inspection: {modalStaff.name}</h3>
              <button type="button" onClick={() => setModalStaff(null)}><X className="w-5 h-5 text-slate-500" /></button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Grooming Status</label>
              <select value={mStatus} onChange={(e) => setMStatus(e.target.value as GroomingStatus)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                <option value="PASS">PASS</option>
                <option value="NEEDS_IMPROVEMENT">NEEDS IMPROVEMENT</option>
                <option value="FAIL">FAIL</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-slate-700">
              <label className="flex items-center gap-2 p-2 bg-slate-50 rounded-xl">
                <input type="checkbox" checked={mUniform} onChange={(e) => setMUniform(e.target.checked)} />
                <span>Clean Uniform</span>
              </label>
              <label className="flex items-center gap-2 p-2 bg-slate-50 rounded-xl">
                <input type="checkbox" checked={mIdCard} onChange={(e) => setMIdCard(e.target.checked)} />
                <span>Access / ID Card</span>
              </label>
              <label className="flex items-center gap-2 p-2 bg-slate-50 rounded-xl">
                <input type="checkbox" checked={mShoes} onChange={(e) => setMShoes(e.target.checked)} />
                <span>Safety / PPE Shoes</span>
              </label>
              <label className="flex items-center gap-2 p-2 bg-slate-50 rounded-xl">
                <input type="checkbox" checked={mHair} onChange={(e) => setMHair(e.target.checked)} />
                <span>Hair & Hygiene</span>
              </label>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Remarks</label>
              <textarea rows={2} value={mRemarks} onChange={(e) => setMRemarks(e.target.value)} placeholder="Notes or improvement coaching required..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setModalStaff(null)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Check</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
