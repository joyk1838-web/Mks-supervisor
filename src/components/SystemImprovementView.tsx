import React, { useState, useEffect, useMemo } from 'react';
import { 
  Lightbulb, 
  Plus, 
  Search, 
  Filter, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  Share2, 
  Download, 
  Calendar, 
  User, 
  MapPin, 
  Building, 
  Tag, 
  ChevronRight, 
  X, 
  Save, 
  Archive, 
  RefreshCw, 
  TrendingUp, 
  Sparkles, 
  ArrowRight,
  Check,
  Ban
} from 'lucide-react';
import { format } from 'date-fns';
import { subscribeToCollection, addDocument, updateDocument, saveDocumentVerified, addDocumentVerified, deleteDocumentVerified } from '../services/db';
import { SystemImprovement, ImprovementStatus } from '../types';
import { logAuditEvent } from '../services/auditService';
import { BRAND } from '../constants/brand';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

const STATUSES: ImprovementStatus[] = [
  'IDEA',
  'REVIEWING',
  'APPROVED',
  'IN PROGRESS',
  'IMPLEMENTED',
  'REJECTED'
];

export default function SystemImprovementView() {
  const [improvements, setImprovements] = useState<SystemImprovement[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters & Tabs
  const [activeTab, setActiveTab] = useState<'all' | 'active' | 'implemented' | 'archived'>('active');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingImprovement, setEditingImprovement] = useState<SystemImprovement | null>(null);
  const [saving, setSaving] = useState(false);

  // Form State
  const [formData, setFormData] = useState<Partial<SystemImprovement>>({
    date: format(new Date(), 'yyyy-MM-dd'),
    source: 'Supervisor Inspection',
    area: '',
    currentProblem: '',
    suggestedImprovement: '',
    reason: '',
    expectedBenefit: '',
    actionRequired: '',
    responsiblePerson: BRAND.supervisorName,
    targetDate: '',
    status: 'IDEA',
    result: '',
    supervisorNotes: '',
    isArchived: false,
  });

  useEffect(() => {
    const unsub = subscribeToCollection('systemImprovements', (data) => {
      setImprovements(data as SystemImprovement[]);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const getNextImprovementId = () => {
    const currentYear = format(new Date(), 'yyyy');
    const existingIds = improvements
      .map(i => i.improvementId)
      .filter(id => id && id.startsWith(`IMP-${currentYear}-`));
    
    let maxNum = 0;
    existingIds.forEach(id => {
      const parts = id.split('-');
      if (parts.length === 3) {
        const num = parseInt(parts[2], 10);
        if (!isNaN(num) && num > maxNum) maxNum = num;
      }
    });
    const nextNum = String(maxNum + 1).padStart(4, '0');
    return `IMP-${currentYear}-${nextNum}`;
  };

  const handleOpenNew = () => {
    setEditingImprovement(null);
    setFormData({
      improvementId: getNextImprovementId(),
      date: format(new Date(), 'yyyy-MM-dd'),
      source: 'Supervisor Inspection',
      area: '',
      currentProblem: '',
      suggestedImprovement: '',
      reason: '',
      expectedBenefit: '',
      actionRequired: '',
      responsiblePerson: BRAND.supervisorName,
      targetDate: '',
      status: 'IDEA',
      result: '',
      supervisorNotes: '',
      isArchived: false,
    });
    setShowModal(true);
  };

  const handleOpenEdit = (imp: SystemImprovement) => {
    setEditingImprovement(imp);
    setFormData({ ...imp });
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.suggestedImprovement?.trim()) return;

    setSaving(true);
    try {
      if (editingImprovement) {
        await saveDocumentVerified('systemImprovements', editingImprovement.id, {
          ...formData,
          updatedAt: new Date(),
        }, {
          module: 'Improvement',
          action: 'UPDATE',
          user: BRAND.supervisorName,
          details: `Updated improvement status to ${formData.status}`
        });
      } else {
        const newImpId = formData.improvementId || getNextImprovementId();
        await addDocumentVerified('systemImprovements', {
          ...formData,
          improvementId: newImpId,
          isArchived: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        }, {
          module: 'Improvement',
          action: 'CREATE',
          user: BRAND.supervisorName,
          details: `Logged new improvement proposal ${newImpId}`
        });
      }
      setShowModal(false);
    } catch (err) {
      console.error('Failed to save improvement:', err);
      alert('Failed to save improvement proposal.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatusChange = async (imp: SystemImprovement, newStatus: ImprovementStatus) => {
    try {
      await saveDocumentVerified('systemImprovements', imp.id, { status: newStatus }, {
        module: 'Improvement',
        action: 'STATUS_CHANGE',
        user: BRAND.supervisorName,
        details: `Changed ${imp.improvementId} status to ${newStatus}`
      });
    } catch (err) {
      console.error('Failed to update status:', err);
    }
  };

  const handleArchive = async (imp: SystemImprovement) => {
    const updatedStatus = !imp.isArchived;
    try {
      await saveDocumentVerified('systemImprovements', imp.id, { isArchived: updatedStatus }, {
        module: 'Improvement',
        action: updatedStatus ? 'ARCHIVE' : 'RESTORE',
        user: BRAND.supervisorName,
        details: `${updatedStatus ? 'Archived' : 'Restored'} ${imp.improvementId}`
      });
    } catch (err) {
      console.error('Failed to archive:', err);
    }
  };

  const handleDownloadPDF = (imp: SystemImprovement) => {
    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.width;
    const margin = 14;
    const contentWidth = pageWidth - margin * 2;

    doc.setFillColor(11, 64, 104);
    doc.rect(margin, 12, contentWidth, 20, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text('CONTINUOUS IMPROVEMENT PROPOSAL & RECORD', margin + 6, 21);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`${BRAND.name} • KAISEN & SERVICE EFFICIENCY LOG`, margin + 6, 27);

    autoTable(doc, {
      startY: 38,
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 3.5, textColor: [30, 41, 59] },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      body: [
        [
          { content: 'Improvement ID:', styles: { fontStyle: 'bold' } },
          imp.improvementId,
          { content: 'Date & Area:', styles: { fontStyle: 'bold' } },
          `${imp.date} • ${imp.area || 'Site Wide'}`
        ],
        [
          { content: 'Initiator / Source:', styles: { fontStyle: 'bold' } },
          imp.source,
          { content: 'Responsible Person:', styles: { fontStyle: 'bold' } },
          imp.responsiblePerson || BRAND.supervisorName
        ],
        [
          { content: 'Status:', styles: { fontStyle: 'bold' } },
          imp.status,
          { content: 'Target Date:', styles: { fontStyle: 'bold' } },
          imp.targetDate || 'Ongoing'
        ]
      ]
    });

    let y = (doc as any).lastAutoTable.finalY + 6;

    autoTable(doc, {
      startY: y,
      theme: 'grid',
      styles: { fontSize: 9, cellPadding: 4, textColor: [30, 41, 59] },
      headStyles: { fillColor: [11, 64, 104], textColor: [255, 255, 255], fontStyle: 'bold' },
      head: [['OPERATIONAL IMPROVEMENT PROGRESSION MATRIX']],
      body: [
        [{ content: '1. Current Problem / Bottleneck:', styles: { fontStyle: 'bold' } }, imp.currentProblem || 'N/A'],
        [{ content: '2. Suggested Improvement Solution:', styles: { fontStyle: 'bold' } }, imp.suggestedImprovement],
        [{ content: '3. Reason for Change:', styles: { fontStyle: 'bold' } }, imp.reason || 'Operational efficiency'],
        [{ content: '4. Expected Benefit to Customer & Site:', styles: { fontStyle: 'bold' } }, imp.expectedBenefit || 'Improved hygiene & lower downtime'],
        [{ content: '5. Action Required to Execute:', styles: { fontStyle: 'bold' } }, imp.actionRequired || 'Standard implementation steps'],
        [{ content: '6. Measured Result / Outcome:', styles: { fontStyle: 'bold' } }, imp.result || 'Pending evaluation upon full rollout']
      ]
    });

    const footerY = 250;
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Official Document • Generated by ${BRAND.name} Operations Management System`, pageWidth / 2, footerY + 25, { align: 'center' });

    doc.save(`Improvement_${imp.improvementId}.pdf`);
  };

  // Metrics
  const metrics = useMemo(() => {
    const active = improvements.filter(i => !i.isArchived);
    const total = active.length;
    const idea = active.filter(i => i.status === 'IDEA' || i.status === 'REVIEWING').length;
    const approved = active.filter(i => i.status === 'APPROVED' || i.status === 'IN PROGRESS').length;
    const implemented = active.filter(i => i.status === 'IMPLEMENTED').length;
    const rejected = active.filter(i => i.status === 'REJECTED').length;

    return { total, idea, approved, implemented, rejected };
  }, [improvements]);

  // Filtered List
  const filteredImprovements = useMemo(() => {
    return improvements.filter(imp => {
      if (activeTab === 'archived' && !imp.isArchived) return false;
      if (activeTab !== 'archived' && imp.isArchived) return false;
      if (activeTab === 'active' && (imp.status === 'IMPLEMENTED' || imp.status === 'REJECTED')) return false;
      if (activeTab === 'implemented' && imp.status !== 'IMPLEMENTED') return false;

      if (filterStatus !== 'ALL' && imp.status !== filterStatus) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const match = 
          (imp.improvementId || '').toLowerCase().includes(q) ||
          (imp.currentProblem || '').toLowerCase().includes(q) ||
          (imp.suggestedImprovement || '').toLowerCase().includes(q) ||
          (imp.area || '').toLowerCase().includes(q) ||
          (imp.source || '').toLowerCase().includes(q);
        if (!match) return false;
      }

      return true;
    }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [improvements, activeTab, filterStatus, searchTerm]);

  return (
    <div className="space-y-6 pb-20">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-2xl bg-amber-50 text-amber-600">
              <Lightbulb className="w-5 h-5" />
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
              System Improvement (Kaizen)
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Propose, evaluate, and track operational improvements: Problem → Suggestion → Action → Result.
          </p>
        </div>

        <button
          onClick={handleOpenNew}
          className="px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-2 shadow-sm transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>+ New Improvement</span>
        </button>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Ideas</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{metrics.total}</p>
          <div className="text-[10px] text-slate-500 mt-0.5">Submitted proposals</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-amber-100 bg-amber-50/20 shadow-xs">
          <p className="text-[10px] font-bold text-amber-600 uppercase tracking-wider">Reviewing / Idea</p>
          <p className="text-2xl font-extrabold text-amber-600 mt-1">{metrics.idea}</p>
          <div className="text-[10px] text-amber-500 mt-0.5">Under evaluation</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-blue-100 bg-blue-50/20 shadow-xs">
          <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">Approved / Active</p>
          <p className="text-2xl font-extrabold text-blue-600 mt-1">{metrics.approved}</p>
          <div className="text-[10px] text-blue-500 mt-0.5">Being implemented</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-emerald-100 bg-emerald-50/20 shadow-xs">
          <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Implemented</p>
          <p className="text-2xl font-extrabold text-emerald-600 mt-1">{metrics.implemented}</p>
          <div className="text-[10px] text-emerald-500 mt-0.5">Measurable success</div>
        </div>
      </div>

      {/* Tabs & Filter Bar */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200/80 space-y-3">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3 overflow-x-auto text-xs">
          <button
            onClick={() => setActiveTab('active')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'active' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Active Pipeline ({metrics.idea + metrics.approved})
          </button>
          <button
            onClick={() => setActiveTab('implemented')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'implemented' ? 'bg-emerald-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Implemented ({metrics.implemented})
          </button>
          <button
            onClick={() => setActiveTab('all')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'all' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            All Ideas ({metrics.total})
          </button>
          <button
            onClick={() => setActiveTab('archived')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'archived' ? 'bg-slate-700 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Archived
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search problem, suggestion, area, or ID..."
              className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="ALL">All Statuses</option>
            {STATUSES.map(st => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Improvement List */}
      <div className="space-y-4">
        {loading ? (
          <div className="p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-200">
            <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
            <p className="text-xs font-bold text-slate-600">Loading System Improvements...</p>
          </div>
        ) : filteredImprovements.length === 0 ? (
          <div className="p-12 text-center text-slate-400 bg-white rounded-3xl border border-slate-200">
            <Lightbulb className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-bold text-slate-700">No Improvement Records Found</p>
            <p className="text-xs text-slate-400 mt-1">
              Encourage cleaners and supervisors to suggest continuous operational improvements.
            </p>
            <button
              onClick={handleOpenNew}
              className="mt-4 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 inline-flex items-center gap-2"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Submit First Improvement</span>
            </button>
          </div>
        ) : (
          filteredImprovements.map((imp) => (
            <div
              key={imp.id}
              className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-xs hover:shadow-md transition-all space-y-3"
            >
              {/* Header Bar */}
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-sm text-slate-900 bg-slate-100 px-2.5 py-1 rounded-xl">
                    {imp.improvementId}
                  </span>
                  <span className={`text-[11px] font-extrabold px-2.5 py-1 rounded-xl uppercase ${
                    imp.status === 'IMPLEMENTED' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                    imp.status === 'APPROVED' || imp.status === 'IN PROGRESS' ? 'bg-blue-50 text-blue-700 border border-blue-200' :
                    imp.status === 'REJECTED' ? 'bg-rose-50 text-rose-700' :
                    'bg-amber-50 text-amber-700'
                  }`}>
                    {imp.status}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" /> {imp.date}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" /> {imp.area || 'Site Wide'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-auto">
                  <select
                    value={imp.status}
                    onChange={(e) => handleQuickStatusChange(imp, e.target.value as ImprovementStatus)}
                    className="text-xs font-bold px-2 py-1 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 focus:outline-none"
                  >
                    {STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>

                  <button
                    onClick={() => handleDownloadPDF(imp)}
                    title="Export PDF"
                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 rounded-lg"
                  >
                    <Download className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => handleOpenEdit(imp)}
                    className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-blue-600 hover:text-white font-bold text-xs text-slate-700 transition-colors"
                  >
                    Edit
                  </button>

                  <button
                    onClick={() => handleArchive(imp)}
                    title={imp.isArchived ? 'Restore' : 'Archive'}
                    className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg"
                  >
                    <Archive className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Progression Matrix (Problem -> Improvement -> Action -> Result) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 bg-rose-50/50 rounded-2xl border border-rose-100">
                  <p className="font-bold text-rose-800 uppercase tracking-wider text-[10px] flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> Current Problem
                  </p>
                  <p className="text-slate-800 font-medium mt-1 leading-relaxed">
                    {imp.currentProblem || 'Problem description not specified.'}
                  </p>
                </div>

                <div className="p-3.5 bg-emerald-50/50 rounded-2xl border border-emerald-100">
                  <p className="font-bold text-emerald-800 uppercase tracking-wider text-[10px] flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Suggested Improvement
                  </p>
                  <p className="text-slate-800 font-medium mt-1 leading-relaxed">
                    {imp.suggestedImprovement}
                  </p>
                </div>
              </div>

              {/* Action Required & Expected Benefit */}
              {(imp.actionRequired || imp.expectedBenefit || imp.result) && (
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/60 text-xs space-y-1.5">
                  {imp.expectedBenefit && (
                    <p className="text-slate-700">
                      <strong className="text-slate-900">Expected Benefit:</strong> {imp.expectedBenefit}
                    </p>
                  )}
                  {imp.actionRequired && (
                    <p className="text-slate-700">
                      <strong className="text-slate-900">Action Required:</strong> {imp.actionRequired}
                    </p>
                  )}
                  {imp.result && (
                    <p className="text-slate-700">
                      <strong className="text-emerald-700">Achieved Result:</strong> {imp.result}
                    </p>
                  )}
                </div>
              )}

              {/* Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-slate-500">
                <div className="flex items-center gap-3">
                  <span>Source: <strong className="text-slate-700">{imp.source}</strong></span>
                  <span>PIC: <strong className="text-slate-700">{imp.responsiblePerson || BRAND.supervisorName}</strong></span>
                  {imp.targetDate && (
                    <span>Target: <strong className="text-slate-700">{imp.targetDate}</strong></span>
                  )}
                </div>
                {imp.supervisorNotes && (
                  <span className="text-slate-400 italic">
                    Note: {imp.supervisorNotes}
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Edit / Create Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/70 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[90vh] flex flex-col">
            <div className="p-4 sm:p-5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-extrabold">
                  {editingImprovement ? `Edit Improvement (${formData.improvementId})` : 'New System Improvement'}
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Record kaizen proposals, actions, and quantifiable operational gains.
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-xl bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">ID</label>
                  <input
                    type="text"
                    disabled
                    value={formData.improvementId || ''}
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl font-mono text-slate-700 font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={formData.date || ''}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Area / Department</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Cleanroom Airlock, Chemical Store"
                    value={formData.area || ''}
                    onChange={(e) => setFormData({ ...formData, area: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Source</label>
                  <select
                    value={formData.source}
                    onChange={(e) => setFormData({ ...formData, source: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  >
                    <option value="Supervisor Inspection">Supervisor Inspection</option>
                    <option value="Cleaner Suggestion">Cleaner Suggestion</option>
                    <option value="Customer Feedback">Customer Feedback</option>
                    <option value="Safety Committee">Safety Committee</option>
                    <option value="Management Review">Management Review</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Responsible Person</label>
                  <input
                    type="text"
                    value={formData.responsiblePerson || ''}
                    onChange={(e) => setFormData({ ...formData, responsiblePerson: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Target Date</label>
                  <input
                    type="date"
                    value={formData.targetDate || ''}
                    onChange={(e) => setFormData({ ...formData, targetDate: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  1. Current Problem / Bottleneck <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Describe the existing issue, waste, or risk..."
                  value={formData.currentProblem || ''}
                  onChange={(e) => setFormData({ ...formData, currentProblem: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  2. Suggested Improvement Solution <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="What is the proposed improvement or new method?"
                  value={formData.suggestedImprovement || ''}
                  onChange={(e) => setFormData({ ...formData, suggestedImprovement: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Reason / Justification</label>
                  <input
                    type="text"
                    placeholder="Why should this be done?"
                    value={formData.reason || ''}
                    onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Expected Benefit</label>
                  <input
                    type="text"
                    placeholder="e.g. Save 30 mins daily, prevent slip hazards"
                    value={formData.expectedBenefit || ''}
                    onChange={(e) => setFormData({ ...formData, expectedBenefit: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Action Required</label>
                <input
                  type="text"
                  placeholder="Specific actions to make this happen..."
                  value={formData.actionRequired || ''}
                  onChange={(e) => setFormData({ ...formData, actionRequired: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Current Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as ImprovementStatus })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  >
                    {STATUSES.map(st => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Supervisor Notes</label>
                  <input
                    type="text"
                    placeholder="Internal remarks..."
                    value={formData.supervisorNotes || ''}
                    onChange={(e) => setFormData({ ...formData, supervisorNotes: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Result / Outcome (When Implemented)
                </label>
                <input
                  type="text"
                  placeholder="Quantifiable result or customer feedback..."
                  value={formData.result || ''}
                  onChange={(e) => setFormData({ ...formData, result: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-slate-700 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 font-bold text-white text-xs flex items-center gap-2 shadow-sm disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Saving...' : 'Save Improvement'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
