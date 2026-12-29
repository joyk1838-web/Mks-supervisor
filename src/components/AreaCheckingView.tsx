import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  MapPin,
  Clock,
  RefreshCcw,
  CheckCircle2,
  AlertTriangle,
  FileText,
  MessageCircle,
  Download,
  Search,
  Calendar,
  Plus,
  X,
  Edit3,
  Trash2,
  FileSpreadsheet,
  ShieldCheck,
  Wrench,
  UserCheck,
  Building2,
  Loader2,
  CheckCheck,
  Camera,
  ExternalLink
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { subscribeToCollection, toDate } from '../services/db';
import {
  SupervisorCheck,
  SupervisorCheckStatus,
  SystemConfig,
  Staff
} from '../types';
import { AreaItem } from '../types/taskMaster';
import { generateDailySupervisorReport } from '../services/pdfService';
import { exportToExcel, generateWhatsAppText, shareOnWhatsApp } from '../services/reportService';
import { subscribeToConfig } from '../services/configService';
import {
  buildFacilityAreaCatalog,
  getCheckBusinessDate,
  saveDailyAreaInspection,
  addCustomFacilityArea,
  deleteAreaCheckRecord,
  FacilityAreaItem
} from '../services/areaInspectionService';
import { uploadEvidencePhoto } from '../services/fileUploadService';
import { getSystemToday, formatDateKL } from '../utils/timezone';
import { BRAND } from '../constants/brand';

type InspectionTab = 'WALKAROUND' | 'LOGS' | 'ARCHIVE';
type WalkFilter = 'ALL' | 'UNCHECKED' | 'ISSUES' | 'CLEAN' | 'CHECKED';

const DEFAULT_QUALITY_CHECKLIST = {
  cleaningQuality: true,
  floor: true,
  glass: true,
  dust: true,
  waste: true,
  toilets: true,
  safety: true,
  customerRequirements: true
};

const QUALITY_CHECKLIST_ITEMS: Array<{ key: keyof typeof DEFAULT_QUALITY_CHECKLIST; label: string }> = [
  { key: 'cleaningQuality', label: 'Cleaning Quality' },
  { key: 'floor', label: 'Floor' },
  { key: 'glass', label: 'Glass' },
  { key: 'dust', label: 'Dust' },
  { key: 'waste', label: 'Waste' },
  { key: 'toilets', label: 'Toilets' },
  { key: 'safety', label: 'Safety' },
  { key: 'customerRequirements', label: 'Customer Req.' }
];

const STATUS_META: Record<
  SupervisorCheckStatus,
  { label: string; badgeClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  [SupervisorCheckStatus.CLEAN]: {
    label: 'PASS (Clean)',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: CheckCircle2
  },
  [SupervisorCheckStatus.NEEDS_ATTENTION]: {
    label: 'NEED ATTENTION',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle
  },
  [SupervisorCheckStatus.NOT_CLEAN]: {
    label: 'FAIL (Not Clean)',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
    icon: AlertTriangle
  },
  [SupervisorCheckStatus.IN_PROGRESS]: {
    label: 'In Progress',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
    icon: Wrench
  },
  [SupervisorCheckStatus.ISSUE_FIXED]: {
    label: 'Issue Fixed (PASS)',
    badgeClass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
    icon: ShieldCheck
  }
};

const DEFAULT_COMPLAINTS = [
  'Dust / Dirty Floor',
  'Overflowing Bin',
  'Washroom Odour / Wet Floor',
  'Missing Consumables (Tissue / Soap)',
  'Smudge / Glass Marks',
  'Spill / Stain'
];

export default function AreaCheckingView() {
  const prefersReducedMotion = useReducedMotion();
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<SupervisorCheck[]>([]);
  const [operationalAreas, setOperationalAreas] = useState<AreaItem[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [config, setConfig] = useState<SystemConfig | null>(null);

  const [selectedDate, setSelectedDate] = useState<string>(() => getSystemToday());
  const [activeTab, setActiveTab] = useState<InspectionTab>('WALKAROUND');
  const [selectedZone, setSelectedZone] = useState<string>('ALL');
  const [walkFilter, setWalkFilter] = useState<WalkFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const [savingAreaKey, setSavingAreaKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Inspection / Edit Issue Modal
  const [inspectModal, setInspectModal] = useState<{
    open: boolean;
    areaName: string;
    zone: string;
    businessDate?: string;
    existingDocId?: string;
    isSpotCheck?: boolean;
  } | null>(null);
  const [modalStatus, setModalStatus] = useState<SupervisorCheckStatus>(SupervisorCheckStatus.NEEDS_ATTENTION);
  const [modalComplaint, setModalComplaint] = useState('');
  const [modalRemarks, setModalRemarks] = useState('');
  const [modalActionTaken, setModalActionTaken] = useState('');
  const [modalCleaner, setModalCleaner] = useState('');
  const [modalChecklist, setModalChecklist] = useState({ ...DEFAULT_QUALITY_CHECKLIST });
  const [modalPhotos, setModalPhotos] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [modalSaving, setModalSaving] = useState(false);

  // Add Area / Spot Check Modal
  const [addAreaModal, setAddAreaModal] = useState<'PERMANENT' | 'SPOT' | null>(null);
  const [newAreaName, setNewAreaName] = useState('');
  const [newAreaZone, setNewAreaZone] = useState('OFFICE AREA');
  const [newSpotStatus, setNewSpotStatus] = useState<SupervisorCheckStatus>(SupervisorCheckStatus.CLEAN);
  const [newSpotRemarks, setNewSpotRemarks] = useState('');
  const [addingArea, setAddingArea] = useState(false);

  useEffect(() => {
    const unsubConfig = subscribeToConfig((data) => setConfig(data));
    const unsubAreas = subscribeToCollection('operationalAreas', (data) => {
      setOperationalAreas(data as AreaItem[]);
    });
    const unsubStaff = subscribeToCollection('staff', (data) => {
      setStaffList((data as Staff[]).filter(s => s.status !== 'RESIGNED' && s.status !== 'TRANSFERRED' && s.isActive !== false));
    });
    const unsubHistory = subscribeToCollection('supervisorChecks', (data) => {
      const sorted = (data as SupervisorCheck[]).sort(
        (a, b) => toDate(b.createdAt).getTime() - toDate(a.createdAt).getTime()
      );
      setHistory(sorted);
      setLoading(false);
    });

    return () => {
      unsubConfig();
      unsubAreas();
      unsubStaff();
      unsubHistory();
    };
  }, []);

  const facilityCatalog = useMemo(
    () => buildFacilityAreaCatalog(operationalAreas, config),
    [operationalAreas, config]
  );

  const selectedDateChecks = useMemo(
    () => history.filter(c => getCheckBusinessDate(c) === selectedDate),
    [history, selectedDate]
  );

  // Latest check per area name (case-insensitive) for selectedDate
  const dailyCheckByAreaMap = useMemo(() => {
    const map = new Map<string, SupervisorCheck>();
    for (const check of selectedDateChecks) {
      const key = (check.location || '').trim().toLowerCase();
      if (!key) continue;
      if (!map.has(key)) {
        map.set(key, check);
      }
    }
    return map;
  }, [selectedDateChecks]);

  const zonesList = useMemo(() => {
    const zSet = new Set<string>();
    facilityCatalog.forEach(a => zSet.add(a.zone));
    return ['ALL', ...Array.from(zSet)];
  }, [facilityCatalog]);

  const metrics = useMemo(() => {
    const total = facilityCatalog.length;
    let checked = 0;
    let clean = 0;
    let issues = 0;
    let fixedOrWorking = 0;

    for (const area of facilityCatalog) {
      const rec = dailyCheckByAreaMap.get(area.name.toLowerCase());
      if (rec) {
        checked++;
        if (rec.status === SupervisorCheckStatus.CLEAN) clean++;
        else if (rec.status === SupervisorCheckStatus.IN_PROGRESS || rec.status === SupervisorCheckStatus.ISSUE_FIXED) fixedOrWorking++;
        else issues++;
      }
    }

    const unchecked = Math.max(0, total - checked);
    const completionPct = total > 0 ? Math.round((checked / total) * 100) : 0;

    return { total, checked, unchecked, clean, issues, fixedOrWorking, completionPct };
  }, [facilityCatalog, dailyCheckByAreaMap]);

  const filteredAreas = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return facilityCatalog.filter(area => {
      if (selectedZone !== 'ALL' && area.zone !== selectedZone) return false;
      const rec = dailyCheckByAreaMap.get(area.name.toLowerCase());
      if (walkFilter === 'UNCHECKED' && rec) return false;
      if (walkFilter === 'CHECKED' && !rec) return false;
      if (walkFilter === 'CLEAN' && rec?.status !== SupervisorCheckStatus.CLEAN) return false;
      if (
        walkFilter === 'ISSUES' &&
        (!rec || rec.status === SupervisorCheckStatus.CLEAN || rec.status === SupervisorCheckStatus.ISSUE_FIXED)
      ) {
        return false;
      }
      if (q) {
        const hay = `${area.name} ${area.zone} ${rec?.remarks || ''} ${rec?.complaint || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [facilityCatalog, selectedZone, walkFilter, searchTerm, dailyCheckByAreaMap]);

  const groupedZones = useMemo(() => {
    const groups: Array<{ zone: string; areas: FacilityAreaItem[] }> = [];
    const byZone = new Map<string, FacilityAreaItem[]>();
    for (const area of filteredAreas) {
      const arr = byZone.get(area.zone) || [];
      arr.push(area);
      byZone.set(area.zone, arr);
    }
    for (const [zone, areas] of byZone.entries()) {
      groups.push({ zone, areas });
    }
    return groups;
  }, [filteredAreas]);

  const archiveDays = useMemo(() => {
    const dayMap = new Map<string, SupervisorCheck[]>();
    for (const c of history) {
      const d = getCheckBusinessDate(c);
      const arr = dayMap.get(d) || [];
      arr.push(c);
      dayMap.set(d, arr);
    }
    return Array.from(dayMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 30);
  }, [history]);

  const complaintChoices = useMemo(() => {
    const cfgList = config?.complaintList && config.complaintList.length > 0 ? config.complaintList : [];
    return Array.from(new Set([...cfgList, ...DEFAULT_COMPLAINTS]));
  }, [config]);

  const handleQuickStatus = async (area: FacilityAreaItem, status: SupervisorCheckStatus) => {
    setSavingAreaKey(area.key);
    setBanner(null);
    const existing = dailyCheckByAreaMap.get(area.name.toLowerCase());
    try {
      await saveDailyAreaInspection(
        {
          areaName: area.name,
          zone: area.zone,
          status,
          businessDate: selectedDate,
          existingDocId: existing?.id,
          remarks:
            status === SupervisorCheckStatus.CLEAN
              ? existing?.remarks || 'Area walked and verified clean.'
              : status === SupervisorCheckStatus.ISSUE_FIXED
              ? existing?.remarks || 'Issue rectified during supervisor round.'
              : existing?.remarks || ''
        },
        config
      );
      setBanner({
        type: 'success',
        text: `${area.name} marked as ${STATUS_META[status].label} for ${selectedDate}.`
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || `Failed to save inspection for ${area.name}.`
      });
    } finally {
      setSavingAreaKey(null);
    }
  };

  const openInspectModal = (area: FacilityAreaItem, initialStatus?: SupervisorCheckStatus) => {
    const existing = dailyCheckByAreaMap.get(area.name.toLowerCase());
    setInspectModal({
      open: true,
      areaName: area.name,
      zone: area.zone,
      existingDocId: existing?.id
    });
    setModalStatus(
      initialStatus ||
        existing?.status ||
        SupervisorCheckStatus.NEEDS_ATTENTION
    );
    setModalComplaint(existing?.complaint || '');
    setModalRemarks(existing?.remarks || existing?.notes || '');
    setModalActionTaken(existing?.actionTaken || '');
    setModalCleaner(existing?.cleanerInCharge || '');
    setModalChecklist(existing?.qualityChecklist ? { ...DEFAULT_QUALITY_CHECKLIST, ...existing.qualityChecklist } : { ...DEFAULT_QUALITY_CHECKLIST });
    setModalPhotos(existing?.photos || []);
  };

  const openEditLogModal = (check: SupervisorCheck) => {
    setInspectModal({
      open: true,
      areaName: check.location,
      zone: check.zone || check.areaType || 'CUSTOM AREAS',
      businessDate: getCheckBusinessDate(check),
      existingDocId: check.id,
      isSpotCheck: check.isSpotCheck
    });
    setModalStatus(check.status);
    setModalComplaint(check.complaint || '');
    setModalRemarks(check.remarks || check.notes || '');
    setModalActionTaken(check.actionTaken || '');
    setModalCleaner(check.cleanerInCharge || '');
    setModalChecklist(check.qualityChecklist ? { ...DEFAULT_QUALITY_CHECKLIST, ...check.qualityChecklist } : { ...DEFAULT_QUALITY_CHECKLIST });
    setModalPhotos(check.photos || []);
  };

  const handleUploadInspectionPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadEvidencePhoto(file);
      setModalPhotos((prev) => [...prev, uploaded.url]);
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Could not upload inspection photo.'
      });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveInspectModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectModal) return;
    setModalSaving(true);
    setBanner(null);
    try {
      await saveDailyAreaInspection(
        {
          areaName: inspectModal.areaName,
          zone: inspectModal.zone,
          status: modalStatus,
          businessDate: inspectModal.businessDate || selectedDate,
          complaint: modalStatus !== SupervisorCheckStatus.CLEAN ? modalComplaint : '',
          remarks: modalRemarks,
          actionTaken: modalActionTaken,
          cleanerInCharge: modalCleaner,
          existingDocId: inspectModal.existingDocId,
          isSpotCheck: inspectModal.isSpotCheck,
          qualityChecklist: modalChecklist,
          photos: modalPhotos
        },
        config
      );
      setBanner({
        type: 'success',
        text: `Saved inspection for ${inspectModal.areaName} (${STATUS_META[modalStatus].label}).`
      });
      setInspectModal(null);
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to save area inspection.'
      });
    } finally {
      setModalSaving(false);
    }
  };

  const handleAddCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAreaName.trim()) return;
    setAddingArea(true);
    setBanner(null);
    const supName = config?.supervisorName || BRAND.supervisorName;
    try {
      if (addAreaModal === 'PERMANENT') {
        await addCustomFacilityArea(newAreaName, newAreaZone, supName);
        setBanner({
          type: 'success',
          text: `Added "${newAreaName.trim()}" to the Daily Facility Area Checklist.`
        });
      } else {
        await saveDailyAreaInspection(
          {
            areaName: newAreaName.trim(),
            zone: newAreaZone,
            status: newSpotStatus,
            businessDate: selectedDate,
            remarks: newSpotRemarks,
            isSpotCheck: true
          },
          config
        );
        setBanner({
          type: 'success',
          text: `Logged spot inspection for "${newAreaName.trim()}".`
        });
      }
      setAddAreaModal(null);
      setNewAreaName('');
      setNewSpotRemarks('');
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to save custom area.'
      });
    } finally {
      setAddingArea(false);
    }
  };

  const handleDeleteLog = async (check: SupervisorCheck) => {
    if (!check.id) return;
    try {
      await deleteAreaCheckRecord(check.id, check.location, config?.supervisorName);
      setConfirmDeleteId(null);
      setBanner({
        type: 'success',
        text: `Removed log entry for ${check.location}.`
      });
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Could not remove inspection log.'
      });
    }
  };

  const handleDayReport = (type: 'pdf' | 'excel' | 'whatsapp', checksOverride?: SupervisorCheck[]) => {
    const targetChecks = checksOverride || selectedDateChecks;
    if (targetChecks.length === 0) {
      setBanner({
        type: 'error',
        text: `No area inspections logged for ${selectedDate} yet.`
      });
      return;
    }

    if (type === 'pdf') {
      generateDailySupervisorReport(targetChecks, config);
    } else if (type === 'excel') {
      exportToExcel(targetChecks);
    } else {
      const text = generateWhatsAppText(targetChecks);
      shareOnWhatsApp(text);
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Top Header */}
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold text-blue-700 tracking-wide">
            Daily Walk-Around Audit · সবগুলো এরিয়া প্রতিদিন ঘুরে চেক
          </p>
          <h2 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight mt-0.5">
            Area Inspection
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Walk through all {metrics.total} facility zones daily, verify cleanliness with one tap, and log corrective actions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl">
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
            <input
              type="date"
              aria-label="Inspection business date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none tabular-nums"
            />
          </div>

          <button
            onClick={() => handleDayReport('pdf')}
            className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF Report</span>
          </button>

          <button
            onClick={() => handleDayReport('excel')}
            className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Excel</span>
          </button>

          <button
            onClick={() => handleDayReport('whatsapp')}
            className="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </button>

          <button
            onClick={() => setAddAreaModal('PERMANENT')}
            className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Area</span>
          </button>
        </div>
      </header>

      {/* Inline Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)} className="p-1 hover:opacity-70" aria-label="Close alert">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Daily Walk-Around Progress Summary Bar */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Daily Walk-Around Coverage</span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-500 font-medium">{formatDateKL(selectedDate, 'display')}</span>
          </div>
          <span className="text-xs font-black text-slate-900 font-mono tabular-nums">
            {metrics.checked} / {metrics.total} Areas Checked ({metrics.completionPct}%)
          </span>
        </div>

        {/* Visual Progress Track */}
        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              metrics.completionPct === 100
                ? 'bg-emerald-600'
                : metrics.issues > 0
                ? 'bg-amber-500'
                : 'bg-blue-600'
            }`}
            style={{ width: `${metrics.completionPct}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-1">
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
            <p className="text-[11px] font-semibold text-slate-500">Total Facility Areas</p>
            <p className="text-lg font-black text-slate-900 font-mono tabular-nums mt-0.5">{metrics.total}</p>
          </div>
          <div className={`p-3 rounded-2xl border ${metrics.unchecked > 0 ? 'bg-amber-50/70 border-amber-200' : 'bg-emerald-50/60 border-emerald-200'}`}>
            <p className="text-[11px] font-semibold text-slate-600">Pending Walk-Around</p>
            <p className={`text-lg font-black font-mono tabular-nums mt-0.5 ${metrics.unchecked > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>
              {metrics.unchecked}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50/50 border border-emerald-200/70">
            <p className="text-[11px] font-semibold text-emerald-700">Verified Clean</p>
            <p className="text-lg font-black text-emerald-800 font-mono tabular-nums mt-0.5">{metrics.clean}</p>
          </div>
          <div className={`p-3 rounded-2xl border ${metrics.issues > 0 ? 'bg-rose-50/70 border-rose-200' : 'bg-slate-50 border-slate-200/70'}`}>
            <p className="text-[11px] font-semibold text-slate-600">Attention / Not Clean</p>
            <p className={`text-lg font-black font-mono tabular-nums mt-0.5 ${metrics.issues > 0 ? 'text-rose-700' : 'text-slate-800'}`}>
              {metrics.issues}
            </p>
          </div>
          <div className="p-3 rounded-2xl bg-blue-50/50 border border-blue-200/70">
            <p className="text-[11px] font-semibold text-blue-700">Fixed / Working</p>
            <p className="text-lg font-black text-blue-800 font-mono tabular-nums mt-0.5">{metrics.fixedOrWorking}</p>
          </div>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-white border border-slate-200 rounded-xl shadow-xs">
          <button
            onClick={() => setActiveTab('WALKAROUND')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'WALKAROUND' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Walk-Around Checklist ({metrics.unchecked > 0 ? `${metrics.unchecked} Left` : 'Complete'})
          </button>
          <button
            onClick={() => setActiveTab('LOGS')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'LOGS' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Inspection Logs ({selectedDateChecks.length})
          </button>
          <button
            onClick={() => setActiveTab('ARCHIVE')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'ARCHIVE' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Daily Archive
          </button>
        </div>

        <button
          onClick={() => setAddAreaModal('SPOT')}
          className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <MapPin className="w-3.5 h-3.5 text-blue-600" />
          <span>Log Spot Check</span>
        </button>
      </div>

      {/* TAB 1: DAILY WALK-AROUND CHECKLIST */}
      {activeTab === 'WALKAROUND' && (
        <div className="space-y-5">
          {/* 100% Complete Celebration Notice */}
          {metrics.total > 0 && metrics.checked === metrics.total && (
            <div className="bg-emerald-900 text-white rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-emerald-700">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                  <CheckCheck className="w-6 h-6 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-sm font-black">All {metrics.total} Facility Areas Checked for {selectedDate}</h3>
                  <p className="text-xs text-emerald-200 mt-0.5">
                    Daily walk-around inspection round is 100% complete. Ready for PDF export and client briefing.
                  </p>
                </div>
              </div>
              <button
                onClick={() => handleDayReport('pdf')}
                className="px-4 py-2.5 bg-white text-emerald-950 hover:bg-emerald-50 rounded-xl text-xs font-black whitespace-nowrap shrink-0"
              >
                Download Daily Audit PDF
              </button>
            </div>
          )}

          {/* Search & Filters */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search area name, room, toilet, corridor, or remarks..."
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                />
              </div>

              <select
                aria-label="Filter by zone"
                value={selectedZone}
                onChange={(e) => setSelectedZone(e.target.value)}
                className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
              >
                {zonesList.map(z => (
                  <option key={z} value={z}>
                    {z === 'ALL' ? `All Facility Zones (${facilityCatalog.length})` : z}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `All (${metrics.total})` },
                  { id: 'UNCHECKED', label: `Unchecked Today (${metrics.unchecked})` },
                  { id: 'ISSUES', label: `Issues (${metrics.issues})` },
                  { id: 'CLEAN', label: `Clean (${metrics.clean})` },
                  { id: 'CHECKED', label: `All Checked (${metrics.checked})` }
                ] as Array<{ id: WalkFilter; label: string }>
              ).map(f => (
                <button
                  key={f.id}
                  onClick={() => setWalkFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    walkFilter === f.id
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Zone Grouped Checklist */}
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="bg-white rounded-2xl border border-slate-200 p-4 h-20 animate-pulse" />
              ))}
            </div>
          ) : groupedZones.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-dashed border-slate-200 space-y-2">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800">No matching areas for the selected filter</p>
              <button
                onClick={() => {
                  setSelectedZone('ALL');
                  setWalkFilter('ALL');
                  setSearchTerm('');
                }}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
              >
                Show All Areas
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              {groupedZones.map(group => {
                const groupChecked = group.areas.filter(a => dailyCheckByAreaMap.has(a.name.toLowerCase())).length;
                return (
                  <section key={group.zone} className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="px-5 py-3.5 bg-slate-50/80 border-b border-slate-200/80 flex items-center justify-between gap-3">
                      <h3 className="text-xs font-black text-slate-900 uppercase tracking-wider">
                        {group.zone}
                      </h3>
                      <span className="text-xs font-bold text-slate-600 font-mono tabular-nums">
                        {groupChecked} / {group.areas.length} checked
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {group.areas.map(area => {
                        const rec = dailyCheckByAreaMap.get(area.name.toLowerCase());
                        const isBusy = savingAreaKey === area.key;
                        const statusInfo = rec ? STATUS_META[rec.status] : null;
                        const StatusIcon = statusInfo?.icon;

                        return (
                          <div
                            key={area.key}
                            className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                              rec ? 'bg-white' : 'bg-amber-50/15 hover:bg-slate-50/70'
                            }`}
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-sm font-bold text-slate-900 truncate">{area.name}</h4>
                                {statusInfo && StatusIcon ? (
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${statusInfo.badgeClass}`}>
                                    <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                                    <span>{statusInfo.label}</span>
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-bold text-amber-700">
                                    · Pending Walk-Around
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                                <span>{area.zone}</span>
                                {rec && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono tabular-nums">{format(toDate(rec.createdAt), 'hh:mm a')}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{rec.supervisorName}</span>
                                  </>
                                )}
                                {rec?.cleanerInCharge && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>Cleaner: {rec.cleanerInCharge}</span>
                                  </>
                                )}
                              </div>

                              {(rec?.complaint || rec?.remarks || (rec?.photos && rec.photos.length > 0)) && (
                                <p className="text-xs text-slate-700 pt-0.5 flex flex-wrap items-center gap-2">
                                  <span>
                                    {rec.complaint ? <span className="font-bold text-rose-700">{rec.complaint}: </span> : null}
                                    {rec.remarks}
                                  </span>
                                  {rec.photos && rec.photos.length > 0 && (
                                    <a
                                      href={rec.photos[0]}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                                    >
                                      <Camera className="w-3 h-3" />
                                      <span>{rec.photos.length} Photo(s)</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  )}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleQuickStatus(area, SupervisorCheckStatus.CLEAN)}
                                className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-50 ${
                                  rec?.status === SupervisorCheckStatus.CLEAN
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200'
                                }`}
                              >
                                {isBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>{rec?.status === SupervisorCheckStatus.CLEAN ? 'Clean ✓' : 'Mark Clean'}</span>
                              </button>

                              {rec && rec.status !== SupervisorCheckStatus.CLEAN && rec.status !== SupervisorCheckStatus.ISSUE_FIXED && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleQuickStatus(area, SupervisorCheckStatus.ISSUE_FIXED)}
                                  className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold bg-cyan-50 hover:bg-cyan-600 text-cyan-800 hover:text-white border border-cyan-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Fixed</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  openInspectModal(
                                    area,
                                    rec?.status || SupervisorCheckStatus.NEEDS_ATTENTION
                                  )
                                }
                                className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>{rec ? 'Update' : 'Issue / Note'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: SELECTED DATE INSPECTION LOGS */}
      {activeTab === 'LOGS' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">
                Completed Checks for {formatDateKL(selectedDate, 'display')}
              </h3>
              <p className="text-xs text-slate-500">
                Chronological walk-around records stored in central Firestore database.
              </p>
            </div>
            <span className="text-xs font-bold text-slate-500 font-mono tabular-nums">
              {selectedDateChecks.length} Records
            </span>
          </div>

          {selectedDateChecks.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <FileText className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">No inspections recorded for {selectedDate} yet</p>
              <button
                onClick={() => setActiveTab('WALKAROUND')}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
              >
                Start Walk-Around Inspection
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              <AnimatePresence mode="popLayout">
                {selectedDateChecks.map(check => {
                  const meta = STATUS_META[check.status] || STATUS_META[SupervisorCheckStatus.CLEAN];
                  const Icon = meta.icon;
                  return (
                    <motion.div
                      key={check.id}
                      initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14 }}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold ${meta.badgeClass}`}>
                            <Icon className="w-3.5 h-3.5" />
                            <span>{meta.label}</span>
                          </span>
                          <h4 className="text-sm font-bold text-slate-900 truncate">{check.location}</h4>
                          {check.isSpotCheck && (
                            <span className="text-[11px] font-semibold text-blue-700">· Spot Check</span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {check.zone || check.areaType} ·{' '}
                          <span className="font-mono tabular-nums">{format(toDate(check.createdAt), 'hh:mm a')}</span> ·{' '}
                          {check.supervisorName}
                          {check.cleanerInCharge ? ` · Cleaner: ${check.cleanerInCharge}` : ''}
                        </p>
                        {(check.complaint || check.remarks || check.actionTaken) && (
                          <p className="text-xs text-slate-700">
                            {check.complaint ? <span className="font-bold text-rose-700">{check.complaint} — </span> : null}
                            {check.remarks}
                            {check.actionTaken ? ` (Action: ${check.actionTaken})` : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => openEditLogModal(check)}
                          className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        {confirmDeleteId === check.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => handleDeleteLog(check)}
                              className="px-2.5 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-bold"
                            >
                              Confirm Delete
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-bold"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(check.id || null)}
                            className="p-2 text-slate-400 hover:text-rose-600 rounded-xl hover:bg-rose-50 transition-colors"
                            aria-label={`Delete check for ${check.location}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DAILY ARCHIVE */}
      {activeTab === 'ARCHIVE' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black text-slate-900">Daily Area Inspection Archive</h3>
              <p className="text-xs text-slate-500">Select any date to review coverage or export PDF/Excel audit reports.</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                <tr>
                  <th className="p-4">Business Date</th>
                  <th className="p-4">Total Checks</th>
                  <th className="p-4">Clean</th>
                  <th className="p-4">Issues / Follow-up</th>
                  <th className="p-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {archiveDays.map(([dateStr, dayChecks]) => {
                  const cleanCount = dayChecks.filter(c => c.status === SupervisorCheckStatus.CLEAN).length;
                  const issueCount = dayChecks.filter(
                    c => c.status === SupervisorCheckStatus.NEEDS_ATTENTION || c.status === SupervisorCheckStatus.NOT_CLEAN
                  ).length;

                  return (
                    <tr key={dateStr} className="hover:bg-slate-50/70">
                      <td className="p-4 font-bold text-slate-900 tabular-nums">
                        {(() => {
                          try {
                            return format(parseISO(dateStr), 'dd MMM yyyy (EEE)');
                          } catch {
                            return dateStr;
                          }
                        })()}
                      </td>
                      <td className="p-4 font-mono tabular-nums font-bold text-slate-700">{dayChecks.length}</td>
                      <td className="p-4 font-mono tabular-nums text-emerald-700 font-bold">{cleanCount}</td>
                      <td className="p-4 font-mono tabular-nums">
                        <span className={issueCount > 0 ? 'text-rose-700 font-bold' : 'text-slate-500'}>
                          {issueCount} issues
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => {
                              setSelectedDate(dateStr);
                              setActiveTab('WALKAROUND');
                            }}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold"
                          >
                            Open Date
                          </button>
                          <button
                            onClick={() => handleDayReport('pdf', dayChecks)}
                            className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold"
                          >
                            PDF
                          </button>
                          <button
                            onClick={() => handleDayReport('excel', dayChecks)}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold"
                          >
                            Excel
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {archiveDays.length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-10 text-center text-slate-400">
                      No historical area inspection records found yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DETAILED INSPECT / ISSUE MODAL */}
      {inspectModal?.open && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between sticky top-0 z-10">
              <div>
                <p className="text-[11px] text-blue-300 font-bold">{inspectModal.zone}</p>
                <h3 className="text-base font-black">{inspectModal.areaName}</h3>
              </div>
              <button onClick={() => setInspectModal(null)} aria-label="Close inspection dialog">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveInspectModal} className="p-6 space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Inspection Status</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(Object.keys(STATUS_META) as SupervisorCheckStatus[]).map(st => {
                    const info = STATUS_META[st];
                    const StIcon = info.icon;
                    const active = modalStatus === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setModalStatus(st)}
                        className={`p-2.5 rounded-xl border font-bold flex items-center gap-1.5 text-left transition-colors ${
                          active ? info.badgeClass : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        <StIcon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{info.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {modalStatus !== SupervisorCheckStatus.CLEAN && (
                <div>
                  <label className="font-bold text-rose-700 block mb-1.5">Finding / Issue Category</label>
                  <div className="grid grid-cols-2 gap-1.5 mb-2">
                    {complaintChoices.map(choice => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => setModalComplaint(choice)}
                        className={`p-2 rounded-xl border text-left text-[11px] font-bold transition-colors ${
                          modalComplaint === choice
                            ? 'bg-rose-50 border-rose-300 text-rose-800'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {choice}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={modalComplaint}
                    onChange={(e) => setModalComplaint(e.target.value)}
                    placeholder="Or type custom issue title..."
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800"
                  />
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">Cleaner In Charge (Employee Master)</label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <select
                    value={modalCleaner}
                    onChange={(e) => setModalCleaner(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800"
                  >
                    <option value="">-- Optional: Select Cleaner --</option>
                    {staffList.map(s => (
                      <option key={s.id} value={s.name}>
                        {s.name} {s.standardArea ? `(${s.standardArea})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Inspection Remarks / Observation</label>
                <textarea
                  rows={2}
                  value={modalRemarks}
                  onChange={(e) => setModalRemarks(e.target.value)}
                  placeholder="Describe condition found during walk-around..."
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Area Quality & Safety Verification Checklist</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {QUALITY_CHECKLIST_ITEMS.map((item) => {
                    const checked = modalChecklist[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setModalChecklist((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                        }
                        className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold text-left transition-colors ${
                          checked
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}
                      >
                        {checked ? '✓ ' : '✕ '}
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Immediate Action Taken (Optional)</label>
                <input
                  type="text"
                  value={modalActionTaken}
                  onChange={(e) => setModalActionTaken(e.target.value)}
                  placeholder="e.g. Dispatched cleaner to mop and replenish soap"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1.5">Inspection Photo Evidence</label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-bold cursor-pointer inline-flex items-center gap-1.5">
                    {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                    <span>{uploadingPhoto ? 'Uploading...' : 'Attach Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleUploadInspectionPhoto}
                      className="hidden"
                      disabled={uploadingPhoto}
                    />
                  </label>
                  {modalPhotos.map((url, idx) => (
                    <a
                      key={idx}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 bg-blue-50 text-blue-700 rounded-lg font-bold inline-flex items-center gap-1"
                    >
                      <span>Photo #{idx + 1}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setInspectModal(null)}
                  className="px-4 py-2.5 border border-slate-200 rounded-xl font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalSaving}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold flex items-center gap-1.5 disabled:opacity-50"
                >
                  {modalSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>{modalSaving ? 'Saving...' : 'Save Inspection'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD PERMANENT AREA / SPOT CHECK MODAL */}
      {addAreaModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="p-5 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-base font-black">
                {addAreaModal === 'PERMANENT' ? 'Add Facility Area to Daily Checklist' : 'Log Spot Area Check'}
              </h3>
              <button onClick={() => setAddAreaModal(null)} aria-label="Close dialog">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddCustomSubmit} className="p-6 space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Zone / Section</label>
                <select
                  value={newAreaZone}
                  onChange={(e) => setNewAreaZone(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                >
                  {zonesList.filter(z => z !== 'ALL').map(z => (
                    <option key={z} value={z}>{z}</option>
                  ))}
                  <option value="CUSTOM AREAS">CUSTOM AREAS</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Area / Location Name</label>
                <input
                  type="text"
                  required
                  value={newAreaName}
                  onChange={(e) => setNewAreaName(e.target.value)}
                  placeholder="e.g. Loading Bay Dock 2 or Pantry Level 2"
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold text-slate-800"
                />
              </div>

              {addAreaModal === 'SPOT' && (
                <>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Condition Status</label>
                    <select
                      value={newSpotStatus}
                      onChange={(e) => setNewSpotStatus(e.target.value as SupervisorCheckStatus)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                    >
                      {(Object.keys(STATUS_META) as SupervisorCheckStatus[]).map(st => (
                        <option key={st} value={st}>{STATUS_META[st].label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Remarks</label>
                    <textarea
                      rows={2}
                      value={newSpotRemarks}
                      onChange={(e) => setNewSpotRemarks(e.target.value)}
                      placeholder="Observation or action taken..."
                      className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAddAreaModal(null)}
                  className="px-4 py-2 border border-slate-200 rounded-xl font-bold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingArea}
                  className="px-5 py-2 bg-slate-900 text-white rounded-xl font-bold flex items-center gap-1.5"
                >
                  {addingArea ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>{addingArea ? 'Saving...' : addAreaModal === 'PERMANENT' ? 'Add Area' : 'Save Spot Check'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
