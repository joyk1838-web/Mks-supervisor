import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  ClipboardCheck,
  FileWarning,
  Loader2,
  Plus,
  X
} from 'lucide-react';
import {
  CompanyNoticeRecord,
  DocumentRenewalRecord,
  InternalAuditRecord,
  SystemConfig
} from '../types';
import { subscribeToCollection, saveDocumentVerified, serverTimestamp } from '../services/db';
import { subscribeToConfig } from '../services/configService';
import { BRAND } from '../constants/brand';
import { getSystemToday } from '../utils/timezone';
import { auth } from '../lib/firebase';

type GovTab = 'AUDITS' | 'RENEWALS' | 'NOTICES';

export default function InternalOpsGovernanceView() {
  const [tab, setTab] = useState<GovTab>('AUDITS');
  const [audits, setAudits] = useState<InternalAuditRecord[]>([]);
  const [renewals, setRenewals] = useState<DocumentRenewalRecord[]>([]);
  const [notices, setNotices] = useState<CompanyNoticeRecord[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ state: 'SAVING' | 'SAVED' | 'FAILED'; text: string } | null>(null);

  // Audit Form
  const [showAuditModal, setShowAuditModal] = useState(false);
  const [auditDate, setAuditDate] = useState(() => getSystemToday());
  const [auditArea, setAuditArea] = useState('');
  const [auditor, setAuditor] = useState<string>(BRAND.supervisorName);
  const [auditSummary, setAuditSummary] = useState('');
  const [auditScore, setAuditScore] = useState(95);
  const [auditStatus, setAuditStatus] = useState<InternalAuditRecord['status']>('PASSED');
  const [auditFindings, setAuditFindings] = useState('');

  // Renewal Form
  const [showRenewalModal, setShowRenewalModal] = useState(false);
  const [docName, setDocName] = useState('');
  const [docType, setDocType] = useState('Work Permit / Safety Cert');
  const [refNo, setRefNo] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [expiryDate, setExpiryDate] = useState(() => getSystemToday());
  const [renewalStatus, setRenewalStatus] = useState<DocumentRenewalRecord['status']>('ACTIVE');

  // Notice Form
  const [showNoticeModal, setShowNoticeModal] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<CompanyNoticeRecord['category']>('OPERATIONS');
  const [noticeAudience, setNoticeAudience] = useState('All Site Cleaners & Supervisors');
  const [noticeContent, setNoticeContent] = useState('');

  const today = getSystemToday();

  useEffect(() => {
    const uCfg = subscribeToConfig(setConfig);
    const u1 = subscribeToCollection('internalAudits', (d) => {
      setAudits((d as InternalAuditRecord[]).filter(x => !x.isArchived).sort((a, b) => b.auditDate.localeCompare(a.auditDate)));
      setLoading(false);
    });
    const u2 = subscribeToCollection('documentRenewals', (d) => {
      setRenewals((d as DocumentRenewalRecord[]).filter(x => !x.isArchived).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)));
    });
    const u3 = subscribeToCollection('companyNotices', (d) => {
      setNotices((d as CompanyNoticeRecord[]).filter(x => !x.isArchived).sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate)));
    });
    return () => {
      uCfg();
      u1();
      u2();
      u3();
    };
  }, []);

  const expiringCount = useMemo(
    () => renewals.filter(r => r.expiryDate <= today || r.status === 'EXPIRED' || r.status === 'EXPIRING SOON').length,
    [renewals, today]
  );

  const actor = config?.supervisorName || auth.currentUser?.displayName || BRAND.supervisorName;

  const handleSaveAudit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auditArea.trim()) return;
    const id = `AUD_${Date.now()}`;
    setBanner({ state: 'SAVING', text: 'Saving Internal Audit...' });
    try {
      await saveDocumentVerified('internalAudits', id, {
        id,
        auditId: `AUD-${today.slice(0, 4)}-${String(audits.length + 1).padStart(3, '0')}`,
        auditDate,
        auditArea: auditArea.trim(),
        auditor: auditor.trim() || actor,
        checklistSummary: auditSummary.trim(),
        scorePercent: Number(auditScore),
        findings: auditFindings.trim(),
        status: auditStatus,
        businessDate: auditDate,
        isArchived: false,
        createdBy: actor,
        createdAt: serverTimestamp()
      }, { module: 'Internal Audit', action: 'CREATE', user: actor, details: auditArea.trim() });
      setShowAuditModal(false);
      setBanner({ state: 'SAVED', text: 'Internal Audit record saved.' });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Failed to save audit.' });
    }
  };

  const handleSaveRenewal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docName.trim()) return;
    const id = `REN_${Date.now()}`;
    setBanner({ state: 'SAVING', text: 'Saving Document Renewal...' });
    try {
      await saveDocumentVerified('documentRenewals', id, {
        id,
        documentName: docName.trim(),
        documentType: docType.trim(),
        referenceNumber: refNo.trim(),
        ownerName: ownerName.trim() || actor,
        expiryDate,
        renewalReminderDays: 30,
        status: expiryDate < today ? 'EXPIRED' : renewalStatus,
        businessDate: expiryDate,
        isArchived: false,
        createdBy: actor,
        createdAt: serverTimestamp()
      }, { module: 'Document Renewal', action: 'CREATE', user: actor, details: `${docName.trim()} (${expiryDate})` });
      setShowRenewalModal(false);
      setBanner({ state: 'SAVED', text: 'Document expiry record saved.' });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Failed to save renewal.' });
    }
  };

  const handleSaveNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeContent.trim()) return;
    const id = `NTC_${Date.now()}`;
    setBanner({ state: 'SAVING', text: 'Publishing Company Notice...' });
    try {
      await saveDocumentVerified('companyNotices', id, {
        id,
        title: noticeTitle.trim(),
        category: noticeCategory,
        effectiveDate: today,
        issuedBy: actor,
        targetAudience: noticeAudience.trim(),
        content: noticeContent.trim(),
        isActive: true,
        businessDate: today,
        isArchived: false,
        createdBy: actor,
        createdAt: serverTimestamp()
      }, { module: 'Company Notices', action: 'CREATE', user: actor, details: noticeTitle.trim() });
      setShowNoticeModal(false);
      setBanner({ state: 'SAVED', text: 'Company notice saved.' });
    } catch (err: any) {
      setBanner({ state: 'FAILED', text: err?.message || 'Failed to save notice.' });
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-wider text-blue-700">
            Internal Nettoyage Station · Compliance & Governance
          </p>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight mt-0.5">
            Internal Audits, Renewals & Company Notices
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Internal audit checklists, permit/certificate expiry tracking, and internal memos.
          </p>
        </div>

        <button
          onClick={() => {
            if (tab === 'AUDITS') setShowAuditModal(true);
            else if (tab === 'RENEWALS') setShowRenewalModal(true);
            else setShowNoticeModal(true);
          }}
          className="px-4 py-2.5 bg-[#0B4068] hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{tab === 'AUDITS' ? 'Log Audit' : tab === 'RENEWALS' ? 'Add Expiry Record' : 'Publish Notice'}</span>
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

      <div className="inline-flex flex-wrap gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-xs">
        <button
          onClick={() => setTab('AUDITS')}
          className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 ${tab === 'AUDITS' ? 'bg-[#0B4068] text-white' : 'text-slate-600'}`}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          <span>Internal Audits ({audits.length})</span>
        </button>
        <button
          onClick={() => setTab('RENEWALS')}
          className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 ${tab === 'RENEWALS' ? 'bg-[#0B4068] text-white' : 'text-slate-600'}`}
        >
          <FileWarning className="w-3.5 h-3.5" />
          <span>Document Expiry / Renewal ({expiringCount > 0 ? `${expiringCount} Due` : renewals.length})</span>
        </button>
        <button
          onClick={() => setTab('NOTICES')}
          className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 ${tab === 'NOTICES' ? 'bg-[#0B4068] text-white' : 'text-slate-600'}`}
        >
          <Bell className="w-3.5 h-3.5" />
          <span>Company Notices ({notices.length})</span>
        </button>
      </div>

      {loading ? (
        <div className="p-12 text-center bg-white rounded-3xl border border-slate-200">
          <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
        </div>
      ) : tab === 'AUDITS' ? (
        <div className="space-y-3">
          {audits.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 text-xs text-slate-500">
              No internal audit checklists logged yet.
            </div>
          ) : audits.map(a => (
            <div key={a.id} className="bg-white rounded-3xl p-5 border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-black text-blue-700">{a.auditId}</span>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-800 text-[11px] font-bold">{a.status}</span>
                  {typeof a.scorePercent === 'number' && <span className="font-mono text-xs font-black text-emerald-700">{a.scorePercent}%</span>}
                </div>
                <span className="font-mono text-xs text-slate-500">{a.auditDate}</span>
              </div>
              <h4 className="text-sm font-black text-slate-900">{a.auditArea}</h4>
              <p className="text-xs text-slate-600">{a.checklistSummary}</p>
              {a.findings && <p className="text-xs text-amber-800 font-semibold">Findings: {a.findings}</p>}
            </div>
          ))}
        </div>
      ) : tab === 'RENEWALS' ? (
        <div className="space-y-3">
          {renewals.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 text-xs text-slate-500">
              No document expiry / renewal trackers created yet.
            </div>
          ) : renewals.map(r => {
            const expired = r.expiryDate < today || r.status === 'EXPIRED';
            return (
              <div key={r.id} className={`rounded-3xl p-5 border space-y-1 ${expired ? 'bg-rose-50/50 border-rose-200' : 'bg-white border-slate-200/80'}`}>
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-black text-slate-900">{r.documentName}</h4>
                  <span className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${expired ? 'bg-rose-600 text-white' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}`}>
                    {expired ? 'EXPIRED / DUE' : r.status}
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  {r.documentType} {r.referenceNumber ? `· Ref: ${r.referenceNumber}` : ''} · Owner: {r.ownerName}
                </p>
                <p className="text-xs font-mono font-bold text-slate-800">Expiry Date: {r.expiryDate}</p>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {notices.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 text-xs text-slate-500">
              No company notices issued yet.
            </div>
          ) : notices.map(n => (
            <div key={n.id} className="bg-white rounded-3xl p-5 border border-slate-200/80 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase ${n.category === 'URGENT' ? 'bg-rose-600 text-white' : 'bg-blue-50 text-blue-700 border border-blue-200'}`}>
                  {n.category}
                </span>
                <span className="font-mono text-xs text-slate-500">{n.effectiveDate}</span>
              </div>
              <h4 className="text-base font-black text-slate-900">{n.title}</h4>
              <p className="text-xs text-slate-700 leading-relaxed">{n.content}</p>
              <p className="text-[11px] text-slate-400">Audience: {n.targetAudience} · Issued by {n.issuedBy}</p>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      {showAuditModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveAudit} className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 space-y-3">
            <h3 className="text-base font-black text-slate-900">Log Internal Audit Checklist</h3>
            <input type="date" value={auditDate} onChange={(e) => setAuditDate(e.target.value)} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
            <input type="text" value={auditArea} onChange={(e) => setAuditArea(e.target.value)} placeholder="Audit Scope / Site Area *" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" required />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min={0} max={100} value={auditScore} onChange={(e) => setAuditScore(Number(e.target.value))} placeholder="Score %" className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-bold" />
              <select value={auditStatus} onChange={(e) => setAuditStatus(e.target.value as any)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                <option value="PASSED">PASSED</option>
                <option value="ACTION REQUIRED">ACTION REQUIRED</option>
                <option value="IN PROGRESS">IN PROGRESS</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </div>
            <textarea rows={2} value={auditSummary} onChange={(e) => setAuditSummary(e.target.value)} placeholder="Checklist summary..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            <input type="text" value={auditFindings} onChange={(e) => setAuditFindings(e.target.value)} placeholder="Findings / Corrective notes" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAuditModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Audit</button>
            </div>
          </form>
        </div>
      )}

      {showRenewalModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveRenewal} className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 space-y-3">
            <h3 className="text-base font-black text-slate-900">Add Document Expiry / Renewal</h3>
            <input type="text" value={docName} onChange={(e) => setDocName(e.target.value)} placeholder="Document / Permit Name *" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" required />
            <input type="text" value={docType} onChange={(e) => setDocType(e.target.value)} placeholder="Document Type" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <input type="text" value={refNo} onChange={(e) => setRefNo(e.target.value)} placeholder="Reference No." className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
              <input type="text" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Owner / Cleaner" className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold" />
              <select value={renewalStatus} onChange={(e) => setRenewalStatus(e.target.value as any)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                <option value="ACTIVE">ACTIVE</option>
                <option value="EXPIRING SOON">EXPIRING SOON</option>
                <option value="EXPIRED">EXPIRED</option>
                <option value="RENEWED">RENEWED</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowRenewalModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Save Renewal</button>
            </div>
          </form>
        </div>
      )}

      {showNoticeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveNotice} className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 space-y-3">
            <h3 className="text-base font-black text-slate-900">Publish Internal Company Notice</h3>
            <input type="text" value={noticeTitle} onChange={(e) => setNoticeTitle(e.target.value)} placeholder="Notice Headline *" className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold" required />
            <div className="grid grid-cols-2 gap-2">
              <select value={noticeCategory} onChange={(e) => setNoticeCategory(e.target.value as any)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold">
                <option value="OPERATIONS">OPERATIONS</option>
                <option value="SAFETY">SAFETY</option>
                <option value="HR">HR</option>
                <option value="POLICY">POLICY</option>
                <option value="URGENT">URGENT</option>
              </select>
              <input type="text" value={noticeAudience} onChange={(e) => setNoticeAudience(e.target.value)} className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" />
            </div>
            <textarea rows={3} value={noticeContent} onChange={(e) => setNoticeContent(e.target.value)} placeholder="Notice message..." className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs" required />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNoticeModal(false)} className="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 bg-[#0B4068] text-white rounded-xl text-xs font-bold">Publish</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
