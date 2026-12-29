import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  ShieldAlert,
  User,
  MapPin,
  FileText,
  Download,
  History,
  X,
  Check,
  Loader2,
  Building2,
  Filter
} from 'lucide-react';
import {
  CustomerComplaint,
  ComplaintStatus,
  ComplaintSeverity,
  Staff
} from '../types';
import { subscribeToCollection, toDate } from '../services/db';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  saveComplaintVerified,
  generateComplaintSummaryPDF
} from '../services/complaintService';
import { BRAND } from '../constants/brand';
import { getSystemToday, getSystemTime } from '../utils/timezone';

export default function ComplaintManagementView({
  initialStaffFilter
}: {
  initialStaffFilter?: string;
}) {
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchQuery, setSearchQuery] = useState(initialStaffFilter || '');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<CustomerComplaint | null>(null);
  const [timelineItem, setTimelineItem] = useState<CustomerComplaint | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const emptyForm = {
    date: getSystemToday(),
    time: getSystemTime(),
    customerName: '',
    customerDepartment: 'Production',
    areaLocation: 'Production Floor',
    category: 'Cleaning Quality',
    severity: 'MEDIUM' as ComplaintSeverity,
    title: '',
    description: '',
    relatedEmployeeId: '',
    relatedEmployeeName: '',
    assignedSupervisor: BRAND.supervisorName,
    rootCause: '',
    immediateAction: '',
    correctiveAction: '',
    preventiveAction: '',
    dueDate: getSystemToday(),
    status: 'NEW' as ComplaintStatus,
    verifiedByCustomer: false,
    customerSignOffName: ''
  };
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    const unsubC = subscribeToCollection('customerComplaints', (data) => {
      const sorted = (data as CustomerComplaint[])
        .filter(c => !c.isArchived)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      setComplaints(sorted);
      setLoading(false);
    });
    const unsubS = subscribeToCollection('staff', (data) => {
      setStaffList((data as Staff[]).sort((a, b) => (a.employeeId || '').localeCompare(b.employeeId || '')));
    });
    return () => {
      unsubC();
      unsubS();
    };
  }, []);

  useEffect(() => {
    if (initialStaffFilter) setSearchQuery(initialStaffFilter);
  }, [initialStaffFilter]);

  const kpis = useMemo(() => {
    const total = complaints.length;
    const open = complaints.filter(c => !['RESOLVED', 'CLOSED'].includes(c.status)).length;
    const critical = complaints.filter(c => (c.severity === 'CRITICAL' || c.severity === 'HIGH') && !['RESOLVED', 'CLOSED'].includes(c.status)).length;
    const waitingVerify = complaints.filter(c => c.status === 'WAITING FOR VERIFICATION').length;
    const resolved = complaints.filter(c => ['RESOLVED', 'CLOSED'].includes(c.status)).length;
    return { total, open, critical, waitingVerify, resolved };
  }, [complaints]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints.filter(c => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (severityFilter !== 'ALL' && c.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        (c.complaintId || '').toLowerCase().includes(q) ||
        (c.title || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q) ||
        (c.areaLocation || '').toLowerCase().includes(q) ||
        (c.customerDepartment || '').toLowerCase().includes(q) ||
        (c.relatedEmployeeName || '').toLowerCase().includes(q) ||
        (c.relatedEmployeeId || '').toLowerCase().includes(q)
      );
    });
  }, [complaints, searchQuery, statusFilter, severityFilter]);

  const handleOpenNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setSaveFeedback(null);
    setShowModal(true);
  };

  const handleOpenEdit = (c: CustomerComplaint) => {
    setEditing(c);
    setForm({
      date: c.date || getSystemToday(),
      time: c.time || getSystemTime(),
      customerName: c.customerName || '',
      customerDepartment: c.customerDepartment || 'Production',
      areaLocation: c.areaLocation || '',
      category: c.category || 'Cleaning Quality',
      severity: c.severity || 'MEDIUM',
      title: c.title || '',
      description: c.description || '',
      relatedEmployeeId: c.relatedEmployeeId || '',
      relatedEmployeeName: c.relatedEmployeeName || '',
      assignedSupervisor: c.assignedSupervisor || BRAND.supervisorName,
      rootCause: c.rootCause || '',
      immediateAction: c.immediateAction || '',
      correctiveAction: c.correctiveAction || '',
      preventiveAction: c.preventiveAction || '',
      dueDate: c.dueDate || getSystemToday(),
      status: c.status || 'NEW',
      verifiedByCustomer: Boolean(c.verifiedByCustomer),
      customerSignOffName: c.customerSignOffName || ''
    });
    setSaveFeedback(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveFeedback(null);
    try {
      const payload: Partial<CustomerComplaint> = {
        ...editing,
        ...form,
        resolvedDate: ['RESOLVED', 'CLOSED'].includes(form.status)
          ? (editing?.resolvedDate || getSystemToday())
          : undefined
      };
      await saveComplaintVerified(payload, {
        isNew: !editing,
        timelineAction: editing ? `Updated (${form.status})` : 'Complaint Registered',
        timelineDetails: `${form.title} · Area: ${form.areaLocation} · CAPA: ${form.correctiveAction || 'Pending'}`
      });
      setSaveFeedback({ type: 'success', text: 'Complaint saved & verified in central database.' });
      setShowModal(false);
    } catch (err: any) {
      setSaveFeedback({ type: 'error', text: err?.message || 'Failed to save complaint.' });
    } finally {
      setSaving(false);
    }
  };

  const handleQuickResolve = async (c: CustomerComplaint) => {
    try {
      await saveComplaintVerified(
        {
          ...c,
          status: 'RESOLVED',
          resolvedDate: getSystemToday()
        },
        {
          isNew: false,
          timelineAction: 'Marked Resolved',
          timelineDetails: `Resolved on ${getSystemToday()} by ${BRAND.supervisorName}`
        }
      );
    } catch (err: any) {
      setSaveFeedback({ type: 'error', text: err?.message || 'Update failed.' });
    }
  };

  return (
    <div className="space-y-6 pb-20">
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-rose-600 mb-1">
            <ShieldAlert className="w-4 h-4" />
            <span>QUALITY ASSURANCE & CAPA WORKFLOW</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
            CUSTOMER COMPLAINT TRACKER
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Track client complaints, cleaner attribution, root-cause CAPA, SLA due dates, and verification sign-off.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => generateComplaintSummaryPDF(filtered)}
            className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-blue-600" />
            <span>Export CAPA PDF</span>
          </button>
          <button
            onClick={handleOpenNew}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Log Complaint</span>
          </button>
        </div>
      </header>

      {saveFeedback && (
        <div className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between ${
          saveFeedback.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-rose-50 border-rose-200 text-rose-800'
        }`}>
          <span>{saveFeedback.text}</span>
          <button onClick={() => setSaveFeedback(null)}>✕</button>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Logged', val: kpis.total, cls: 'bg-white border-slate-200 text-slate-900' },
          { label: 'Open / Active', val: kpis.open, cls: 'bg-amber-50/70 border-amber-200 text-amber-900' },
          { label: 'High / Critical', val: kpis.critical, cls: 'bg-rose-50/70 border-rose-200 text-rose-900' },
          { label: 'Waiting Verification', val: kpis.waitingVerify, cls: 'bg-blue-50/70 border-blue-200 text-blue-900' },
          { label: 'Resolved / Closed', val: kpis.resolved, cls: 'bg-emerald-50/70 border-emerald-200 text-emerald-900' }
        ].map((k) => (
          <div key={k.label} className={`p-4 rounded-2xl border shadow-xs ${k.cls}`}>
            <p className="text-[10px] font-black uppercase tracking-wider opacity-70">{k.label}</p>
            <p className="text-2xl font-black font-mono tabular-nums mt-1">{k.val}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search complaint ID, cleaner name, area, or description..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
        >
          <option value="ALL">All Statuses</option>
          {COMPLAINT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
        >
          <option value="ALL">All Severities</option>
          <option value="LOW">LOW</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="HIGH">HIGH</option>
          <option value="CRITICAL">CRITICAL</option>
        </select>
      </div>

      {/* Complaints List */}
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-800">No complaints matching current filters</p>
          <p className="text-xs text-slate-500 mt-1">All logged customer complaints and CAPA investigations appear here.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map(c => {
            const isDone = ['RESOLVED', 'CLOSED'].includes(c.status);
            return (
              <div key={c.id} className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                        {c.complaintId}
                      </span>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                        c.severity === 'CRITICAL' ? 'bg-rose-600 text-white' :
                        c.severity === 'HIGH' ? 'bg-rose-100 text-rose-800' :
                        c.severity === 'MEDIUM' ? 'bg-amber-100 text-amber-800' :
                        'bg-slate-100 text-slate-700'
                      }`}>
                        {c.severity}
                      </span>
                      <span className={`text-[10px] font-black px-2 py-0.5 rounded-md ${
                        isDone ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-900 text-white'
                      }`}>
                        {c.status}
                      </span>
                    </div>
                    <h3 className="text-sm font-black text-slate-900 mt-2">{c.title}</h3>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 shrink-0">{c.date}</span>
                </div>

                <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100">
                  {c.description}
                </p>

                <div className="flex flex-wrap gap-3 text-[11px] text-slate-600 font-semibold">
                  <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-slate-400" /> {c.areaLocation}</span>
                  <span className="flex items-center gap-1"><Building2 className="w-3.5 h-3.5 text-slate-400" /> {c.customerDepartment}</span>
                  {c.relatedEmployeeName && (
                    <span className="flex items-center gap-1 text-blue-700">
                      <User className="w-3.5 h-3.5" /> {c.relatedEmployeeName} ({c.relatedEmployeeId})
                    </span>
                  )}
                </div>

                {c.correctiveAction && (
                  <div className="text-[11px] bg-emerald-50/70 text-emerald-900 p-2.5 rounded-xl border border-emerald-200/80">
                    <strong>CAPA:</strong> {c.correctiveAction}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                  <button
                    onClick={() => setTimelineItem(c)}
                    className="text-xs font-bold text-slate-600 hover:text-blue-600 flex items-center gap-1"
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Timeline ({c.timeline?.length || 1})</span>
                  </button>
                  <div className="flex items-center gap-2">
                    {!isDone && (
                      <button
                        onClick={() => handleQuickResolve(c)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-[11px] font-bold flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Resolve
                      </button>
                    )}
                    <button
                      onClick={() => handleOpenEdit(c)}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-[11px] font-bold"
                    >
                      Manage / CAPA
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-base font-black">{editing ? `Manage ${editing.complaintId}` : 'Register Customer Complaint'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1.5 hover:bg-slate-800 rounded-full"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Date</label>
                  <input type="date" required value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Severity</label>
                  <select value={form.severity} onChange={e => setForm({ ...form, severity: e.target.value as ComplaintSeverity })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold">
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="CRITICAL">CRITICAL</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Status</label>
                  <select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as ComplaintStatus })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold">
                    {COMPLAINT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Customer / PIC Name</label>
                  <input type="text" required value={form.customerName} onChange={e => setForm({ ...form, customerName: e.target.value })} placeholder="Client requestor name" className="w-full p-2.5 bg-slate-50 border rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Department</label>
                  <input type="text" required value={form.customerDepartment} onChange={e => setForm({ ...form, customerDepartment: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Area / Location</label>
                  <input type="text" required value={form.areaLocation} onChange={e => setForm({ ...form, areaLocation: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Category</label>
                  <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold">
                    {COMPLAINT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-600 block mb-1">Complaint Title</label>
                <input type="text" required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Short summary of issue" className="w-full p-2.5 bg-slate-50 border rounded-xl" />
              </div>

              <div>
                <label className="font-bold text-slate-600 block mb-1">Description</label>
                <textarea required rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Related Cleaner (Employee Master)</label>
                  <select
                    value={form.relatedEmployeeId}
                    onChange={e => {
                      const emp = staffList.find(s => s.employeeId === e.target.value || s.id === e.target.value);
                      setForm({
                        ...form,
                        relatedEmployeeId: emp?.employeeId || e.target.value,
                        relatedEmployeeName: emp?.name || ''
                      });
                    }}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold"
                  >
                    <option value="">-- Unassigned / Area Wide --</option>
                    {staffList.map(s => (
                      <option key={s.id} value={s.employeeId || s.id}>{s.name} ({s.employeeId || s.id})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">SLA Due Date</label>
                  <input type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Root Cause Analysis</label>
                  <input type="text" value={form.rootCause} onChange={e => setForm({ ...form, rootCause: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl" />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Corrective & Preventive Action (CAPA)</label>
                  <input type="text" value={form.correctiveAction} onChange={e => setForm({ ...form, correctiveAction: e.target.value })} className="w-full p-2.5 bg-slate-50 border rounded-xl" />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 border rounded-xl font-bold">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold flex items-center gap-2">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>{saving ? 'Saving & Verifying...' : 'Save Complaint'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Timeline Drawer */}
      {timelineItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-sm font-black text-slate-900">Activity Timeline · {timelineItem.complaintId}</h3>
              <button onClick={() => setTimelineItem(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="space-y-3 max-h-80 overflow-y-auto text-xs">
              {(timelineItem.timeline || []).map(tl => (
                <div key={tl.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="flex justify-between font-bold text-slate-900">
                    <span>{tl.action}</span>
                    <span className="font-mono text-[10px] text-slate-500">{tl.timestamp}</span>
                  </div>
                  <p className="text-slate-600 mt-1">{tl.details}</p>
                  <p className="text-[10px] text-slate-400 mt-1">By: {tl.performedBy}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
