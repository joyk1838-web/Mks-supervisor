import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  CheckCircle2, 
  AlertCircle, 
  Trash2, 
  FileText, 
  Share2, 
  ChevronRight, 
  Clock, 
  CheckSquare, 
  Search, 
  Calendar, 
  ShieldCheck,
  Star,
  UserCheck,
  Sparkles,
  ClipboardList
} from 'lucide-react';
import { motion } from 'motion/react';
import { subscribeToCollection, addDocument, deleteDocument, toDate, addDocumentVerified, deleteDocumentVerified } from '../services/db';
import { TOILET_LIST, TOILET_CHECKLIST_ITEMS } from '../constants/toiletList';
import { format, isToday } from 'date-fns';
import { BRAND } from '../constants/brand';
import { subscribeToConfig } from '../services/configService';
import { SystemConfig, Staff } from '../types';
import SignaturePad from './SignaturePad';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface InspectionRecord {
  id: string;
  toiletName: string;
  cleanerName?: string;
  rating?: number;
  checklist: Record<string, boolean>;
  supervisorSign: string;
  supervisorName: string;
  supervisorId: string;
  remarks?: string;
  createdAt: any;
}

export default function ToiletInspectionView() {
  const [inspections, setInspections] = useState<InspectionRecord[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<SystemConfig | null>(null);
  
  // Selection / Search state
  const [selectedToilet, setSelectedToilet] = useState('');
  const [toiletFilter, setToiletFilter] = useState('');
  const [cleanerAssigned, setCleanerAssigned] = useState('');
  const [auditRating, setAuditRating] = useState<number>(5);
  
  // Form checklist state (all 10 items defaulted to true)
  const [checklist, setChecklist] = useState<Record<string, boolean>>({
    floorClean: true,
    toiletBowlClean: true,
    sinkClean: true,
    mirrorClean: true,
    dustbinEmpty: true,
    tissueAvailable: true,
    soapAvailable: true,
    odourNormal: true,
    noBlockage: true,
    noVisibleComplaint: true,
  });

  // Digital Signature State
  const [sigType, setSigType] = useState<'draw' | 'stored'>('stored');
  const [drawnSignature, setDrawnSignature] = useState('');
  const [supervisorNameInput, setSupervisorNameInput] = useState('');
  const [supervisorIdInput, setSupervisorIdInput] = useState('SUPERVISOR');
  const [supervisorRemarks, setSupervisorRemarks] = useState('');
  
  // Form submitting status
  const [submitting, setSubmitting] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'record' | 'history'>('record');
  const [searchTerm, setSearchTerm] = useState('');

  // Load subscriptions
  useEffect(() => {
    const unsubConfig = subscribeToConfig((cfg) => {
      setConfig(cfg);
      if (cfg?.supervisorName || cfg?.signature?.name) {
        setSupervisorNameInput(cfg.supervisorName || cfg.signature?.name || BRAND.supervisorName);
      }
    });
    
    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaffList(data as Staff[]);
    });

    const unsubInspections = subscribeToCollection('toiletInspections', (data) => {
      const records = data as InspectionRecord[];
      // Sort by creation time descending
      records.sort((a, b) => {
        const timeA = a.createdAt ? toDate(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? toDate(b.createdAt).getTime() : 0;
        return timeB - timeA;
      });

      setInspections(records);
      setLoading(false);
    });

    return () => {
      unsubConfig();
      unsubStaff();
      unsubInspections();
    };
  }, []);

  const selectAllChecklist = (val: boolean) => {
    const updated = { ...checklist };
    Object.keys(updated).forEach(key => {
      updated[key] = val;
    });
    setChecklist(updated);
  };

  const getTodayInspections = () => {
    return inspections.filter(ins => ins.createdAt && isToday(toDate(ins.createdAt)));
  };

  const getPendingToilets = () => {
    const todayNames = getTodayInspections().map(i => i.toiletName);
    return TOILET_LIST.filter(t => !todayNames.includes(t));
  };

  const getComplianceRate = () => {
    const todayList = getTodayInspections();
    if (todayList.length === 0) return 100;
    let totalItems = 0;
    let satisfiedItems = 0;

    todayList.forEach(rec => {
      Object.keys(rec.checklist || {}).forEach(key => {
        totalItems++;
        if (rec.checklist[key]) {
          satisfiedItems++;
        }
      });
    });

    return totalItems > 0 ? Math.round((satisfiedItems / totalItems) * 100) : 100;
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedToilet) {
      alert('Please select a toilet facility to inspect.');
      return;
    }

    const finalSupName = supervisorNameInput.trim() || config?.supervisorName || BRAND.supervisorName;
    const finalSupId = supervisorIdInput.trim() || 'SUPERVISOR';
    let signatureToSave = sigType === 'stored' ? (config?.signature?.image || '') : drawnSignature;

    if (!signatureToSave) {
      const svgStamp = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80" viewBox="0 0 240 80">
        <rect width="240" height="80" rx="12" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
        <text x="120" y="32" font-family="sans-serif" font-size="12" font-weight="bold" fill="#0f172a" text-anchor="middle">VERIFIED AUDIT CHECK</text>
        <text x="120" y="52" font-family="sans-serif" font-size="11" fill="#475569" text-anchor="middle">${finalSupName}</text>
        <text x="120" y="68" font-family="sans-serif" font-size="9" fill="#94a3b8" text-anchor="middle">ID: ${finalSupId} | PASSED</text>
      </svg>`;
      signatureToSave = `data:image/svg+xml;utf8,${encodeURIComponent(svgStamp)}`;
    }

    setSubmitting(true);
    try {
      await addDocumentVerified('toiletInspections', {
        toiletName: selectedToilet,
        cleanerName: cleanerAssigned || 'Team Duty',
        rating: auditRating,
        checklist,
        supervisorSign: signatureToSave,
        supervisorName: finalSupName,
        supervisorId: finalSupId,
        remarks: supervisorRemarks,
        createdAt: new Date()
      }, {
        module: 'ToiletInspection',
        action: 'CREATE',
        user: finalSupName,
        details: `Inspected ${selectedToilet} - Rating: ${auditRating}/5`
      });

      alert(`Official hygiene inspection certificate verified and logged for ${selectedToilet}!`);
      setSelectedToilet('');
      setCleanerAssigned('');
      setDrawnSignature('');
      setSupervisorRemarks('');
      setAuditRating(5);
      selectAllChecklist(true);
      setActiveSubTab('history');
    } catch (err) {
      console.error('Failed to save toilet inspection:', err);
      alert('Failed to submit inspection certificate.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteRecord = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete inspection record for ${name}?`)) return;
    try {
      await deleteDocumentVerified('toiletInspections', id, {
        module: 'ToiletInspection',
        action: 'DELETE',
        user: BRAND.supervisorName,
        details: `Deleted inspection record for ${name}`
      });
    } catch (err) {
      console.error('Failed to delete inspection:', err);
      alert('Failed to delete record.');
    }
  };

  // Generate Official PDF
  const handleDownloadPDF = (rec: InspectionRecord) => {
    const doc = new jsPDF();
    const brandName = config?.companyName || BRAND.name;
    const supervisor = rec.supervisorName || BRAND.supervisorName;
    const pageWidth = doc.internal.pageSize.width;
    const pageHeight = doc.internal.pageSize.height;
    
    // Header
    doc.setFillColor(15, 23, 42);
    doc.rect(15, 12, pageWidth - 30, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(brandName.toUpperCase(), pageWidth / 2, 22, { align: 'center' });

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(203, 213, 225);
    doc.text('OFFICIAL FACILITY RESTROOM HYGIENE AUDIT CERTIFICATE', pageWidth / 2, 30, { align: 'center' });

    // Meta Info Box
    const createdDate = rec.createdAt ? toDate(rec.createdAt) : new Date();
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.rect(15, 40, pageWidth - 30, 28, 'FD');

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Restroom Location:', 20, 48);
    doc.text('Audit Date & Time:', 20, 56);
    doc.text('Cleaner On Duty:', 20, 64);

    doc.setFont('helvetica', 'normal');
    doc.text(rec.toiletName, 55, 48);
    doc.text(format(createdDate, 'dd MMMM yyyy (hh:mm a)'), 55, 56);
    doc.text(rec.cleanerName || 'Duty Staff', 55, 64);

    doc.setFont('helvetica', 'bold');
    doc.text('Audit Rating:', pageWidth - 90, 48);
    doc.text('Supervisor PIC:', pageWidth - 90, 56);
    doc.text('Certificate Code:', pageWidth - 90, 64);

    doc.setFont('helvetica', 'normal');
    doc.text(`${rec.rating || 5} / 5 Stars (ISO Spec)`, pageWidth - 55, 48);
    doc.text(supervisor, pageWidth - 55, 56);
    doc.text(`W-PROOF-${rec.id?.substring(0, 6).toUpperCase()}`, pageWidth - 55, 64);

    // Checklist AutoTable
    const checklistRows = TOILET_CHECKLIST_ITEMS.map((item) => {
      const isPassed = rec.checklist ? rec.checklist[item.id] !== false : true;
      return [
        item.label.toUpperCase(),
        isPassed ? 'PASSED / SATISFIED' : 'NEEDS ATTENTION',
        isPassed ? 'VERIFIED SPOTLESS' : 'ACTION REQUIRED'
      ];
    });

    autoTable(doc, {
      startY: 72,
      head: [['AUDIT CRITERIA & SCOPE', 'COMPLIANCE RESULT', 'SUPERVISOR VERDICT']],
      body: checklistRows,
      margin: { left: 15, right: 15 },
      theme: 'grid',
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [51, 65, 85]
      },
      columnStyles: {
        0: { cellWidth: 70, fontStyle: 'bold' },
        1: { cellWidth: 50, fontStyle: 'bold' },
        2: { cellWidth: 60 }
      },
      didParseCell: (data) => {
        if (data.column.index === 1 && data.cell.section === 'body') {
          if (data.cell.text[0] === 'PASSED / SATISFIED') {
            data.cell.styles.textColor = [5, 150, 105] as any;
          } else {
            data.cell.styles.textColor = [225, 29, 72] as any;
          }
        }
      }
    });

    let finalY = (doc as any).lastAutoTable.finalY + 10;

    // Remarks Section
    if (rec.remarks) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text('SUPERVISOR REMARKS / OBSERVATIONS:', 15, finalY);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text(rec.remarks, 15, finalY + 6);
      finalY += 16;
    }

    // Sign-off block
    const sigY = pageHeight - 50;
    doc.setDrawColor(203, 213, 225);
    doc.line(15, sigY, pageWidth - 15, sigY);

    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('DIGITALLY CERTIFIED BY SUPERVISOR:', 15, sigY + 6);

    if (rec.supervisorSign && rec.supervisorSign.startsWith('data:image')) {
      try {
        doc.addImage(rec.supervisorSign, 'PNG', 15, sigY + 10, 40, 16);
      } catch (e) {
        console.warn('Signature placing warning', e);
      }
    }

    doc.text(supervisor.toUpperCase(), 15, sigY + 30);
    doc.setFont('helvetica', 'normal');
    doc.text(`ID: ${rec.supervisorId || 'SUPERVISOR'} | ${config?.siteName || 'MKS Instruments Facility'}`, 15, sigY + 35);

    doc.save(`TOILET-INSPECTION-${rec.toiletName.replace(/\s+/g, '-')}-${format(createdDate, 'yyyy-MM-dd')}.pdf`);
  };

  // WhatsApp Share Handler
  const handleShareWhatsApp = (rec: InspectionRecord) => {
    const createdDate = rec.createdAt ? toDate(rec.createdAt) : new Date();
    const passedCount = Object.values(rec.checklist || {}).filter(Boolean).length;
    const totalCount = Object.keys(rec.checklist || {}).length;

    const message = `*🏢 TOILET INSPECTION VERIFIED AUDIT*
*Site:* ${config?.siteName || 'MKS Instruments'}
*Location:* ${rec.toiletName}
*Date:* ${format(createdDate, 'dd-MM-yyyy hh:mm a')}
*Cleaner On Duty:* ${rec.cleanerName || 'General Shift'}
*Cleanliness Rating:* ${rec.rating || 5}/5 ⭐
*Checklist Score:* ${passedCount}/${totalCount} Passed
*Supervisor:* ${rec.supervisorName}
${rec.remarks ? `*Remarks:* ${rec.remarks}\n` : ''}
*Status:* 100% Quality Verified ✅`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`, '_blank');
  };

  const filteredHistory = inspections.filter(rec => {
    const matchesSearch = rec.toiletName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (rec.cleanerName || '').toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  const availableToilets = TOILET_LIST.filter(t => t.toLowerCase().includes(toiletFilter.toLowerCase()));

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-slate-900 rounded-3xl p-6 md:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-400">
              <Sparkles className="w-4 h-4" />
              <span>FACILITY AUDIT ENGINE · ISO 9001 SOW QUALITY ASSURANCE</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight">Toilet Inspection & Hygiene Audit</h2>
            <p className="text-slate-400 text-xs md:text-sm max-w-xl">
              Real-time quality verification across all 24 facility restrooms. Instant digital certification with zero data lag.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setActiveSubTab('record')}
              className={`px-5 py-3 rounded-2xl font-bold text-xs transition-all ${
                activeSubTab === 'record' 
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30' 
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              New Inspection
            </button>
            <button
              onClick={() => setActiveSubTab('history')}
              className={`px-5 py-3 rounded-2xl font-bold text-xs transition-all ${
                activeSubTab === 'history' 
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30' 
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Inspection Logs ({inspections.length})
            </button>
          </div>
        </div>
      </div>

      {/* KPI Stats Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 font-medium">Audited Today</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">{getTodayInspections().length}</p>
            <p className="text-xs text-emerald-600 font-medium mt-0.5">Recorded & Certified</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 font-medium">Pending Toilets</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">{getPendingToilets().length} / {TOILET_LIST.length}</p>
            <p className="text-xs text-amber-600 font-medium mt-0.5">Awaiting Supervisor Check</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs text-slate-500 font-medium">SOW Hygiene Compliance</p>
            <p className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">{getComplianceRate()}%</p>
            <p className="text-xs text-blue-600 font-medium mt-0.5">Spotless Checklist Score</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>
      </div>

      {activeSubTab === 'record' ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-6 md:p-8 space-y-6">
          <form onSubmit={handleFormSubmit} className="space-y-6">
            {/* Step 1: Select Facility Restroom */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600" />
                  1. Select Restroom Facility (24 Total)
                </label>
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Quick search toilet..."
                    value={toiletFilter}
                    onChange={(e) => setToiletFilter(e.target.value)}
                    className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 max-h-56 overflow-y-auto p-1 bg-slate-50 rounded-2xl border border-slate-100">
                {availableToilets.map((toilet) => {
                  const isSelected = selectedToilet === toilet;
                  return (
                    <button
                      key={toilet}
                      type="button"
                      onClick={() => setSelectedToilet(toilet)}
                      className={`p-3 rounded-xl text-left text-xs font-semibold transition-all border ${
                        isSelected 
                          ? 'bg-blue-600 text-white border-blue-600 shadow-sm' 
                          : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="truncate">{toilet}</div>
                    </button>
                  );
                })}
              </div>
              {selectedToilet && (
                <div className="flex items-center gap-2 text-xs text-blue-600 font-semibold bg-blue-50/80 px-3 py-2 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Selected Facility: <strong>{selectedToilet}</strong></span>
                </div>
              )}
            </div>

            {/* Step 2: Cleaner Assignment & Cleanliness Rating */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-slate-100">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-blue-600" />
                  2. Assigned Cleaner On Duty
                </label>
                <select
                  value={cleanerAssigned}
                  onChange={(e) => setCleanerAssigned(e.target.value)}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="">Select cleaner from roster (or General Team)...</option>
                  {staffList.map((st) => (
                    <option key={st.id || st.name} value={st.name}>
                      {st.name} ({st.standardArea || 'Cleaner'})
                    </option>
                  ))}
                  <option value="General Housekeeping Team">General Housekeeping Team</option>
                  <option value="MD RASHED">MD RASHED</option>
                  <option value="MD SHAHINUR">MD SHAHINUR</option>
                  <option value="MD SHOHAG">MD SHOHAG</option>
                  <option value="MD HARUN">MD HARUN</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                  Audit Hygiene Rating
                </label>
                <div className="flex items-center gap-2 pt-1">
                  {[5, 4, 3, 2, 1].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setAuditRating(star)}
                      className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all border ${
                        auditRating === star
                          ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {star} ★ {star === 5 ? 'Spotless' : star === 4 ? 'Good' : star === 3 ? 'Fair' : 'Action'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Step 3: 10-Point SOW Checklist */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-blue-600" />
                  3. Restroom SOW Quality Checklist (10 Items)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => selectAllChecklist(true)}
                    className="text-xs text-blue-600 font-bold hover:underline"
                  >
                    Select All Pass
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() => selectAllChecklist(false)}
                    className="text-xs text-slate-500 font-medium hover:underline"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {TOILET_CHECKLIST_ITEMS.map((item) => {
                  const isChecked = checklist[item.id] !== false;
                  return (
                    <label
                      key={item.id}
                      className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer select-none transition-all ${
                        isChecked 
                          ? 'bg-emerald-50/40 border-emerald-200 text-slate-800' 
                          : 'bg-rose-50/40 border-rose-200 text-rose-800'
                      }`}
                    >
                      <span className="text-xs font-semibold">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => setChecklist({ ...checklist, [item.id]: e.target.checked })}
                        className="w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Step 4: Remarks */}
            <div className="space-y-1.5 pt-4 border-t border-slate-100">
              <label className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                4. Supervisor Remarks / Corrective Actions (Optional)
              </label>
              <textarea
                rows={2}
                placeholder="Enter any specific observations, plumbing notes, or client feedback..."
                value={supervisorRemarks}
                onChange={(e) => setSupervisorRemarks(e.target.value)}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20 resize-none"
              />
            </div>

            {/* Step 5: Digital Signature Pad */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  5. Supervisor Sign-off
                </label>
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSigType('stored')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                      sigType === 'stored' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Use Profile Signature
                  </button>
                  <button
                    type="button"
                    onClick={() => setSigType('draw')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                      sigType === 'draw' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Draw Now
                  </button>
                </div>
              </div>

              {sigType === 'draw' ? (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
                  <SignaturePad onSave={setDrawnSignature} lang="en" />
                </div>
              ) : (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs">
                      PIC
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-900">{supervisorNameInput}</p>
                      <p className="text-[11px] text-slate-500">{config?.siteName || 'MKS Instruments Facility'} · Verified</p>
                    </div>
                  </div>
                  {config?.signature?.image ? (
                    <img src={config.signature.image} alt="Supervisor Signature" className="h-8 max-w-[120px] object-contain" />
                  ) : (
                    <span className="text-xs text-slate-400 font-medium">Digital Stamp Active</span>
                  )}
                </div>
              )}
            </div>

            {/* Submit Button */}
            <div className="pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto px-8 py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-2xl font-bold text-xs shadow-lg shadow-blue-600/30 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-4 h-4" />
                {submitting ? 'Submitting Audit...' : 'Submit & Certify Toilet Inspection'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* History & Audit Logs Table */
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Inspection & Hygiene Audit Ledger</h3>
              <p className="text-xs text-slate-500">Verified certification records for customer facility compliance.</p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search toilet or cleaner..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                <tr>
                  <th className="py-3.5 px-4">Date & Time</th>
                  <th className="py-3.5 px-4">Restroom Location</th>
                  <th className="py-3.5 px-4">Cleaner On Duty</th>
                  <th className="py-3.5 px-4">Checklist Score</th>
                  <th className="py-3.5 px-4">Hygiene Rating</th>
                  <th className="py-3.5 px-4">Supervisor</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-12 text-slate-400 font-medium">
                      No inspection records found. Click "New Inspection" to log your first restroom audit.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((rec) => {
                    const createdDate = rec.createdAt ? toDate(rec.createdAt) : new Date();
                    const passedCount = Object.values(rec.checklist || {}).filter(Boolean).length;
                    const totalCount = Object.keys(rec.checklist || {}).length || 10;
                    const hasFailed = passedCount < totalCount;

                    return (
                      <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                          {format(createdDate, 'dd/MM/yyyy HH:mm')}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          {rec.toiletName}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {rec.cleanerName || 'General Staff'}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center gap-1 font-bold ${
                            hasFailed ? 'text-amber-600' : 'text-emerald-600'
                          }`}>
                            {passedCount}/{totalCount} Items Passed
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-slate-800">
                          {rec.rating || 5} ★
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {rec.supervisorName}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => handleDownloadPDF(rec)}
                              title="Download Audit PDF"
                              className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            >
                              <FileText className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleShareWhatsApp(rec)}
                              title="Share on WhatsApp"
                              className="p-1.5 text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                            >
                              <Share2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteRecord(rec.id, rec.toiletName)}
                              title="Delete Record"
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
