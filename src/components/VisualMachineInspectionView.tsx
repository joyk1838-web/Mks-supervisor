import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ClipboardCheck, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  Search, 
  Plus, 
  RotateCcw, 
  Calendar, 
  Clock, 
  Camera, 
  Image as ImageIcon, 
  Check, 
  Trash2, 
  Download, 
  Share2, 
  Filter, 
  Wrench, 
  ShieldCheck, 
  Eye, 
  User, 
  Zap, 
  RefreshCw,
  Printer,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  FileText,
  FileSpreadsheet,
  CheckCheck,
  Maximize2,
  Minimize2,
  ListCheck
} from 'lucide-react';
import { 
  subscribeToCollection, 
  setDocument, 
  serverTimestamp, 
  toDate, 
  triggerGlobalSyncRefresh, 
  onAppForegroundOrSync 
} from '../services/db';
import { 
  CANONICAL_MACHINES, 
  getChecklistForMachine, 
  MasterMachineItem 
} from '../constants/machines';
import { 
  VisualMachineInspectionRecord, 
  VisualCheckItemResult, 
  OverallInspectionStatus, 
  SystemConfig 
} from '../types';
import { subscribeToConfig } from '../services/configService';
import { BRAND } from '../constants/brand';
import { getSystemToday, getSystemTime, formatDateKL, APP_TIMEZONE } from '../utils/timezone';
import { getDeviceType } from '../utils/device';
import SignaturePad from './SignaturePad';
import MachineInspectionPdfPreviewModal from './MachineInspectionPdfPreviewModal';
import { generateVisualInspectionReport, buildVisualInspectionPdfDoc } from '../services/pdfService';
import { format, isSameDay, isSameWeek, isSameMonth, subMonths, parseISO, startOfDay, endOfDay, endOfWeek } from 'date-fns';
import * as XLSX from 'xlsx';

type ViewTab = 'INSPECT' | 'HISTORY';
type HistoryDateFilter = 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'PREV_MONTH' | 'ALL' | 'CUSTOM';
type ItemStatus = 'GOOD' | 'NEED ATTENTION' | 'UNSAFE/FAIL' | 'N/A';

export default function VisualMachineInspectionView() {
  const [activeTab, setActiveTab] = useState<ViewTab>('INSPECT');
  const [config, setConfig] = useState<SystemConfig | null>(null);
  const [dbMachines, setDbMachines] = useState<MasterMachineItem[]>([]);
  const [inspectionSessions, setInspectionSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // 1-Page A4 PDF Preview Modal State
  const [showOnePagePreview, setShowOnePagePreview] = useState(false);
  const [previewInspectionData, setPreviewInspectionData] = useState<any>(null);

  // Form Metadata State
  const [inspectionDate, setInspectionDate] = useState(() => getSystemToday());
  const [inspectionTime, setInspectionTime] = useState(() => getSystemTime().slice(0, 5));
  const [weekEnding, setWeekEnding] = useState(() => 
    format(endOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-\'W\'ww')
  );
  const [inspectorName, setInspectorName] = useState(() => BRAND.supervisorName || 'MD JOY HOSSEN');
  const [siteName, setSiteName] = useState(() => BRAND.name ? `${BRAND.name} Site Operations` : 'MKS SITE OPERATIONS');
  const [overallRemarks, setOverallRemarks] = useState('');
  const [signatureData, setSignatureData] = useState<string>('');
  const [showSignaturePad, setShowSignaturePad] = useState(false);

  // Active Machines List from Machine Master (Auto-Loaded)
  const activeMachines: MasterMachineItem[] = useMemo(() => {
    if (dbMachines.length > 0) {
      // Use active machines from Firestore machines collection
      const activeFromDb = dbMachines.filter((m: any) => m.isActive !== false);
      if (activeFromDb.length > 0) {
        return activeFromDb;
      }
    }
    // Fallback to canonical machines
    return CANONICAL_MACHINES;
  }, [dbMachines]);

  // Inspection Checklist State: [machineId]: { [item]: { status, remarks, photo } }
  const [machineChecklists, setMachineChecklists] = useState<Record<string, Record<string, {
    status: ItemStatus;
    remarks: string;
    photo?: string;
  }>>>({});

  // Machine-specific notes/remarks
  const [machineRemarks, setMachineRemarks] = useState<Record<string, string>>({});

  // Expand/Collapse state per machine card
  const [expandedMachines, setExpandedMachines] = useState<Record<string, boolean>>({});

  // General attached photos
  const [generalPhotos, setGeneralPhotos] = useState<string[]>([]);

  // Save Transaction State
  const [saveStatus, setSaveStatus] = useState<'IDLE' | 'SAVING' | 'SUCCESS' | 'ERROR'>('IDLE');
  const [saveErrorMsg, setSaveErrorMsg] = useState('');
  const [lastSavedSession, setLastSavedSession] = useState<any | null>(null);

  // History Filters
  const [dateFilter, setDateFilter] = useState<HistoryDateFilter>('ALL');
  const [customStartDate, setCustomStartDate] = useState(() => getSystemToday());
  const [customEndDate, setCustomEndDate] = useState(() => getSystemToday());
  const [historySearch, setHistorySearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Detail Modal for viewing past inspection session
  const [viewingSession, setViewingSession] = useState<any | null>(null);

  // Photo Input Ref
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoTarget, setPhotoTarget] = useState<{ machineId?: string; item?: string } | null>(null);

  // 1. Subscribe to config and machines from central database
  useEffect(() => {
    const unsubConfig = subscribeToConfig((cfg) => {
      setConfig(cfg);
      if (cfg?.siteName) {
        setSiteName(`${cfg.siteName} SITE OPERATIONS`);
      }
      if (cfg?.supervisorName) {
        setInspectorName(cfg.supervisorName);
      }
    });

    // Subscribe to central machines collection (Machine Master)
    const unsubMachines = subscribeToCollection('machines', (data) => {
      if (Array.isArray(data) && data.length > 0) {
        const activeOnly = (data as any[]).filter(m => m.isActive !== false);
        setDbMachines(activeOnly);
      }
    });

    // Subscribe to visualMachineInspections collection (Complete sessions)
    const unsubInspections = subscribeToCollection('visualMachineInspections', (data) => {
      const sorted = (data as any[]).sort((a, b) => {
        const timeB = b.createdAt ? toDate(b.createdAt).getTime() : new Date(`${b.date}T${b.time || '00:00'}`).getTime();
        const timeA = a.createdAt ? toDate(a.createdAt).getTime() : new Date(`${a.date}T${a.time || '00:00'}`).getTime();
        return timeB - timeA;
      });
      setInspectionSessions(sorted);
      setLoading(false);
    });

    const unsubForeground = onAppForegroundOrSync(() => {
      // Background sync refresh
    });

    return () => {
      unsubConfig();
      unsubMachines();
      unsubInspections();
      unsubForeground();
    };
  }, []);

  // 2. Initialize checklists for ALL active machines automatically
  useEffect(() => {
    if (!activeMachines.length) return;

    setMachineChecklists(prev => {
      const nextMap = { ...prev };
      activeMachines.forEach(m => {
        if (!nextMap[m.id]) {
          const items = getChecklistForMachine(m.name);
          const itemMap: Record<string, { status: ItemStatus; remarks: string; photo?: string }> = {};
          items.forEach(it => {
            itemMap[it] = { status: 'GOOD', remarks: '', photo: '' };
          });
          nextMap[m.id] = itemMap;
        }
      });
      return nextMap;
    });

    setExpandedMachines(prev => {
      const nextExp = { ...prev };
      activeMachines.forEach(m => {
        if (nextExp[m.id] === undefined) {
          nextExp[m.id] = true; // Expanded by default
        }
      });
      return nextExp;
    });
  }, [activeMachines]);

  // Derived Overall Status for each machine & summary metrics
  const machineEvaluations = useMemo(() => {
    return activeMachines.map((m, idx) => {
      const checks = machineChecklists[m.id] || {};
      const checkEntries = Object.entries(checks);
      
      let overallStatus: 'GOOD' | 'NEED ATTENTION' | 'UNSAFE/FAIL' = 'GOOD';
      if (checkEntries.some(([_, v]) => v.status === 'UNSAFE/FAIL')) {
        overallStatus = 'UNSAFE/FAIL';
      } else if (checkEntries.some(([_, v]) => v.status === 'NEED ATTENTION')) {
        overallStatus = 'NEED ATTENTION';
      }

      return {
        ...m,
        displayIndex: idx + 1,
        overallStatus,
        remarks: machineRemarks[m.id] || '',
        checks
      };
    });
  }, [activeMachines, machineChecklists, machineRemarks]);

  // Real-time calculated summary numbers
  const stats = useMemo(() => {
    const total = machineEvaluations.length;
    const good = machineEvaluations.filter(m => m.overallStatus === 'GOOD').length;
    const attention = machineEvaluations.filter(m => m.overallStatus === 'NEED ATTENTION').length;
    const unsafe = machineEvaluations.filter(m => m.overallStatus === 'UNSAFE/FAIL').length;
    return { total, good, attention, unsafe };
  }, [machineEvaluations]);

  // Overall inspection session verdict
  const sessionOverallStatus = useMemo(() => {
    if (stats.unsafe > 0) return 'UNSAFE/FAIL';
    if (stats.attention > 0) return 'NEED ATTENTION';
    return 'GOOD';
  }, [stats]);

  // Checklist Item Status Change
  const handleItemStatusChange = (machineId: string, item: string, status: ItemStatus) => {
    setMachineChecklists(prev => ({
      ...prev,
      [machineId]: {
        ...(prev[machineId] || {}),
        [item]: {
          ...(prev[machineId]?.[item] || { remarks: '', photo: '' }),
          status
        }
      }
    }));
  };

  // Checklist Item Remarks Change
  const handleItemRemarksChange = (machineId: string, item: string, remarks: string) => {
    setMachineChecklists(prev => ({
      ...prev,
      [machineId]: {
        ...(prev[machineId] || {}),
        [item]: {
          ...(prev[machineId]?.[item] || { status: 'GOOD', photo: '' }),
          remarks
        }
      }
    }));
  };

  // Quick Action: Set all checkpoints of a specific machine to GOOD
  const handleSetMachineAllGood = (machineId: string, machineName: string) => {
    const items = getChecklistForMachine(machineName);
    const updatedItems: Record<string, { status: ItemStatus; remarks: string; photo?: string }> = {};
    items.forEach(it => {
      updatedItems[it] = {
        status: 'GOOD',
        remarks: machineChecklists[machineId]?.[it]?.remarks || '',
        photo: machineChecklists[machineId]?.[it]?.photo || ''
      };
    });
    setMachineChecklists(prev => ({
      ...prev,
      [machineId]: updatedItems
    }));
  };

  // Quick Action: Set all active machines to GOOD in 1-click
  const handleMarkAllMachinesGood = () => {
    const newMap: Record<string, Record<string, { status: ItemStatus; remarks: string; photo?: string }>> = {};
    activeMachines.forEach(m => {
      const items = getChecklistForMachine(m.name);
      const itemMap: Record<string, { status: ItemStatus; remarks: string; photo?: string }> = {};
      items.forEach(it => {
        itemMap[it] = { status: 'GOOD', remarks: '', photo: '' };
      });
      newMap[m.id] = itemMap;
    });
    setMachineChecklists(newMap);
  };

  // Expand / Collapse Toggles
  const toggleExpandMachine = (machineId: string) => {
    setExpandedMachines(prev => ({
      ...prev,
      [machineId]: !prev[machineId]
    }));
  };

  const toggleExpandAll = (expand: boolean) => {
    const newExp: Record<string, boolean> = {};
    activeMachines.forEach(m => {
      newExp[m.id] = expand;
    });
    setExpandedMachines(newExp);
  };

  // Photo Upload Handler
  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !photoTarget) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      if (photoTarget.machineId && photoTarget.item) {
        setMachineChecklists(prev => ({
          ...prev,
          [photoTarget.machineId!]: {
            ...(prev[photoTarget.machineId!] || {}),
            [photoTarget.item!]: {
              ...(prev[photoTarget.machineId!]?.[photoTarget.item!] || { status: 'GOOD', remarks: '' }),
              photo: base64
            }
          }
        }));
      } else {
        setGeneralPhotos(prev => [...prev, base64]);
      }
      setPhotoTarget(null);
      if (photoInputRef.current) photoInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  // Reset entire form
  const resetForm = () => {
    const newMap: Record<string, Record<string, { status: ItemStatus; remarks: string; photo?: string }>> = {};
    activeMachines.forEach(m => {
      const items = getChecklistForMachine(m.name);
      const itemMap: Record<string, { status: ItemStatus; remarks: string; photo?: string }> = {};
      items.forEach(it => {
        itemMap[it] = { status: 'GOOD', remarks: '', photo: '' };
      });
      newMap[m.id] = itemMap;
    });
    setMachineChecklists(newMap);
    setMachineRemarks({});
    setOverallRemarks('');
    setGeneralPhotos([]);
    setSignatureData('');
    setInspectionDate(getSystemToday());
    setInspectionTime(getSystemTime().slice(0, 5));
    setWeekEnding(format(endOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-\'W\'ww'));
    setSaveStatus('IDLE');
    setLastSavedSession(null);
  };

  // Prepare full session payload for report/PDF preview
  const buildCurrentSessionPayload = () => {
    const evaluatedMachinesPayload = machineEvaluations.map(m => {
      const items = Object.entries(m.checks).map(([item, d]) => ({
        item,
        status: d.status,
        remarks: d.remarks || '',
        photo: d.photo || ''
      }));

      const visualChecks: Record<string, string> = {};
      items.forEach(it => {
        visualChecks[it.item] = it.status === 'GOOD' ? 'good' : it.status === 'UNSAFE/FAIL' ? 'unsafe' : it.status === 'NEED ATTENTION' ? 'need_attention' : 'n/a';
      });

      return {
        machineId: m.id,
        machineName: m.name,
        type: m.type || '',
        serialNumber: m.serialNumber || '',
        category: m.category || '',
        overallStatus: m.overallStatus,
        remarks: m.remarks,
        items,
        visualChecks
      };
    });

    const timestamp = Date.now().toString().slice(-4);
    const inspectionId = `INS-${inspectionDate.replace(/-/g, '')}-${timestamp}`;

    return {
      inspectionId,
      date: inspectionDate,
      inspectionDate: inspectionDate,
      time: inspectionTime,
      weekEnding,
      week: weekEnding,
      inspector: inspectorName,
      supervisorName: inspectorName,
      site: siteName,
      overallRemarks,
      signature: signatureData || config?.signature?.image || '',
      totalMachines: evaluatedMachinesPayload.length,
      goodCount: stats.good,
      attentionCount: stats.attention,
      unsafeCount: stats.unsafe,
      overallStatus: sessionOverallStatus,
      machines: evaluatedMachinesPayload
    };
  };

  // SAVE COMPLETE INSPECTION SESSION TO CENTRAL DATABASE
  const handleSaveCompleteInspection = async () => {
    setSaveStatus('SAVING');
    setSaveErrorMsg('');

    try {
      const sessionPayload = {
        ...buildCurrentSessionPayload(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdDevice: getDeviceType(),
        updatedDevice: getDeviceType()
      };

      // 1. Save to central 'visualMachineInspections' collection
      await setDocument('visualMachineInspections', sessionPayload.inspectionId, sessionPayload);

      // 2. Dual-write to 'machineInspections' for backward compatibility
      try {
        await setDocument('machineInspections', sessionPayload.inspectionId, sessionPayload);
      } catch (e) {
        console.warn('Sync to machineInspections non-critical notice:', e);
      }

      // 3. Broadcast sync to refresh across phone, laptop, and browser
      triggerGlobalSyncRefresh();

      setSaveStatus('SUCCESS');
      setLastSavedSession(sessionPayload);
    } catch (err: any) {
      console.error('Failed to save complete inspection:', err);
      setSaveStatus('ERROR');
      setSaveErrorMsg(err?.message || 'Failed to save to central database.');
    }
  };

  // OPEN 1-PAGE A4 REPORT PREVIEW MODAL
  const handleOpenOnePageReport = (sessionData?: any) => {
    const payload = sessionData || lastSavedSession || buildCurrentSessionPayload();
    setPreviewInspectionData(payload);
    setShowOnePagePreview(true);
  };

  // Filtered History (One record per complete inspection session)
  const filteredHistory = useMemo(() => {
    return inspectionSessions.filter(item => {
      // Date filter
      if (dateFilter === 'TODAY' && item.date !== getSystemToday()) return false;
      if (dateFilter === 'THIS_WEEK' && !isSameWeek(parseISO(item.date), parseISO(getSystemToday()), { weekStartsOn: 1 })) return false;
      if (dateFilter === 'THIS_MONTH' && !isSameMonth(parseISO(item.date), parseISO(getSystemToday()))) return false;
      if (dateFilter === 'PREV_MONTH') {
        const prevMonth = subMonths(parseISO(getSystemToday()), 1);
        if (!isSameMonth(parseISO(item.date), prevMonth)) return false;
      }
      if (dateFilter === 'CUSTOM') {
        if (item.date < customStartDate || item.date > customEndDate) return false;
      }

      // Status filter
      if (statusFilter !== 'ALL') {
        const s = String(item.overallStatus || '').toUpperCase();
        if (statusFilter === 'PASS' && s !== 'PASS' && s !== 'GOOD') return false;
        if (statusFilter === 'ATTENTION' && s !== 'ATTENTION' && s !== 'NEED ATTENTION') return false;
        if (statusFilter === 'FAIL' && s !== 'FAIL' && s !== 'UNSAFE/FAIL') return false;
      }

      // Search term
      if (historySearch.trim()) {
        const q = historySearch.toLowerCase().trim();
        const matchId = item.inspectionId?.toLowerCase().includes(q);
        const matchInspector = item.inspector?.toLowerCase().includes(q) || item.supervisorName?.toLowerCase().includes(q);
        const matchRemarks = item.overallRemarks?.toLowerCase().includes(q);
        const matchMachine = item.machines?.some((m: any) => 
          m.machineName?.toLowerCase().includes(q) || m.machineId?.toLowerCase().includes(q)
        );
        if (!matchId && !matchInspector && !matchRemarks && !matchMachine) return false;
      }

      return true;
    });
  }, [inspectionSessions, dateFilter, customStartDate, customEndDate, statusFilter, historySearch]);

  // Export History to Excel
  const exportHistoryExcel = () => {
    const data = filteredHistory.map(h => ({
      'Inspection Session ID': h.inspectionId,
      'Date': h.date,
      'Time': h.time || '',
      'Week': h.weekEnding || h.week || '',
      'Inspector': h.inspector || h.supervisorName || '',
      'Total Machines Inspected': h.totalMachines || h.machines?.length || 0,
      'Good Condition': h.goodCount || h.machines?.filter((m: any) => m.overallStatus === 'GOOD' || m.overallStatus === 'PASS' || m.overallStatus === 'good').length || 0,
      'Need Attention': h.attentionCount || h.machines?.filter((m: any) => m.overallStatus === 'NEED ATTENTION' || m.overallStatus === 'ATTENTION' || m.overallStatus === 'need_attention').length || 0,
      'Unsafe / Fail': h.unsafeCount || h.machines?.filter((m: any) => m.overallStatus === 'UNSAFE/FAIL' || m.overallStatus === 'FAIL' || m.overallStatus === 'unsafe').length || 0,
      'Overall Status': h.overallStatus || 'PASS',
      'Remarks': h.overallRemarks || '',
      'Device': h.createdDevice || 'Online'
    }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Visual Inspection Sessions');
    XLSX.writeFile(wb, `Visual_Machine_Inspection_Sessions_${getSystemToday()}.xlsx`);
  };

  // WhatsApp Share for an Inspection Session
  const shareSessionWhatsApp = (session: any) => {
    const total = session.totalMachines || session.machines?.length || 0;
    const good = session.goodCount ?? session.machines?.filter((m: any) => m.overallStatus === 'GOOD' || m.overallStatus === 'PASS' || m.overallStatus === 'good').length ?? 0;
    const attention = session.attentionCount ?? session.machines?.filter((m: any) => m.overallStatus === 'NEED ATTENTION' || m.overallStatus === 'ATTENTION' || m.overallStatus === 'need_attention').length ?? 0;
    const unsafe = session.unsafeCount ?? session.machines?.filter((m: any) => m.overallStatus === 'UNSAFE/FAIL' || m.overallStatus === 'FAIL' || m.overallStatus === 'unsafe').length ?? 0;

    let msg = `*MACHINE VISUAL INSPECTION & VERIFICATION*\n`;
    msg += `MKS CLEANING - OPERATIONAL SAFETY COMPLIANCE\n\n`;
    msg += `📋 Session ID: *${session.inspectionId}*\n`;
    msg += `📅 Date: *${session.date}* (${session.time || 'Complete'})\n`;
    msg += `🗓️ Week: *${session.weekEnding || session.week || ''}*\n`;
    msg += `📍 Site: *${session.site || 'MKS SITE OPERATIONS'}*\n`;
    msg += `👤 Inspector: *${session.inspector || session.supervisorName || BRAND.supervisorName}*\n\n`;
    
    msg += `*SUMMARY DASHBOARD:*\n`;
    msg += `• Machines Checked: *${total}*\n`;
    msg += `• Good Condition: *${good}* ✅\n`;
    msg += `• Need Attention: *${attention}* ⚠️\n`;
    msg += `• Unsafe / Fail: *${unsafe}* ❌\n\n`;

    if (unsafe > 0) {
      msg += `*SUPERVISOR DECLARATION:*\n`;
      msg += `“Machine inspection completed. One or more machines require corrective action before safe operational use.”\n\n`;
    } else {
      msg += `*SUPERVISOR DECLARATION:*\n`;
      msg += `“All machines have been visually inspected and found to be in safe working condition for operational use.”\n\n`;
    }

    msg += `_One-Page Official Verification Record (ISO Compliant)_\n`;
    msg += `_Central Database Sync Completed_`;

    const url = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(url, '_blank');
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Hidden file input for camera/photo capture */}
      <input 
        type="file" 
        accept="image/*" 
        capture="environment" 
        ref={photoInputRef}
        onChange={handlePhotoFileChange}
        className="hidden" 
      />

      {/* HEADER BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs">
        <div>
          <div className="flex items-center gap-3">
            <div className="p-3 bg-blue-600 text-white rounded-2xl shadow-md shadow-blue-500/20">
              <ClipboardCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  VISUAL MACHINE INSPECTION
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800 border border-blue-200">
                  ALL-IN-ONE
                </span>
              </div>
              <p className="text-xs text-slate-500 font-medium">
                Comprehensive machine safety and functionality visual checklist · 1 Central Cloud Database
              </p>
            </div>
          </div>
        </div>

        {/* View Toggle Tabs */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => handleOpenOnePageReport()}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-md active:scale-95 transition-all"
            title="Generate and preview the official 1-Page A4 PDF report for All Machines"
          >
            <FileText className="w-4 h-4" />
            <span>Generate 1-Page A4 Report</span>
          </button>

          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl shrink-0">
            <button
              onClick={() => setActiveTab('INSPECT')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'INSPECT'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>Inspect All ({activeMachines.length})</span>
            </button>
            <button
              onClick={() => setActiveTab('HISTORY')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'HISTORY'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-4 h-4" />
              <span>History ({inspectionSessions.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: INSPECT ALL MACHINES TOGETHER */}
      {activeTab === 'INSPECT' && (
        <div className="space-y-6">
          
          {/* BANNER 1: "ALL MACHINES SELECTED" NOTICE */}
          <div className="bg-gradient-to-r from-emerald-50 via-teal-50 to-emerald-50 border border-emerald-200/90 p-5 rounded-3xl shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="p-2.5 bg-emerald-600 text-white rounded-2xl shadow-xs shrink-0">
                  <CheckCheck className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-600 text-white tracking-wider">
                      ✓ ALL MACHINES SELECTED
                    </span>
                    <span className="text-xs font-extrabold text-emerald-950">
                      {activeMachines.length} Active Machines Loaded
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-emerald-800 mt-0.5">
                    "All active machines will be included in this inspection."
                  </p>
                  <p className="text-[11px] text-emerald-700/80">
                    Source: Machine Master → Active equipment. No manual machine-by-machine selection needed.
                  </p>
                </div>
              </div>

              {/* Quick Batch Tools */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleMarkAllMachinesGood}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-white text-emerald-800 hover:bg-emerald-100 border border-emerald-300 transition-colors flex items-center gap-1.5 shadow-2xs"
                  title="Sets all checkpoint items of all 10 machines to GOOD"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Quick Mark All 10 Machines GOOD</span>
                </button>
                <button
                  type="button"
                  onClick={() => toggleExpandAll(true)}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 transition-colors"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={() => toggleExpandAll(false)}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 transition-colors"
                >
                  Collapse All
                </button>
              </div>
            </div>
          </div>

          {/* INSPECTION METADATA & LIVE SUMMARY COUNTERS */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-black text-slate-900 tracking-tight flex items-center gap-2">
                  <ListCheck className="w-5 h-5 text-blue-600" />
                  <span>ALL MACHINES — VISUAL INSPECTION</span>
                </h2>
                <p className="text-xs text-slate-500 font-medium mt-0.5">
                  Complete all equipment checkpoints below. Saved as 1 complete session and exported to 1-Page A4 PDF.
                </p>
              </div>

              {/* Live Metric Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="px-3.5 py-2 rounded-2xl bg-blue-50/80 border border-blue-100 flex flex-col items-center">
                  <span className="text-[10px] font-black text-blue-700 uppercase tracking-widest">MACHINES CHECKED</span>
                  <span className="text-lg font-black text-blue-900">{stats.total}</span>
                </div>
                <div className="px-3.5 py-2 rounded-2xl bg-emerald-50/80 border border-emerald-100 flex flex-col items-center">
                  <span className="text-[10px] font-black text-emerald-700 uppercase tracking-widest">GOOD CONDITION</span>
                  <span className="text-lg font-black text-emerald-800">{stats.good}</span>
                </div>
                <div className="px-3.5 py-2 rounded-2xl bg-amber-50/80 border border-amber-100 flex flex-col items-center">
                  <span className="text-[10px] font-black text-amber-700 uppercase tracking-widest">NEED ATTENTION</span>
                  <span className="text-lg font-black text-amber-800">{stats.attention}</span>
                </div>
                <div className="px-3.5 py-2 rounded-2xl bg-rose-50/80 border border-rose-100 flex flex-col items-center">
                  <span className="text-[10px] font-black text-rose-700 uppercase tracking-widest">UNSAFE/FAIL</span>
                  <span className="text-lg font-black text-rose-800">{stats.unsafe}</span>
                </div>
              </div>
            </div>

            {/* Session Metadata Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100 text-xs">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  Inspection Date
                </label>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="date"
                    value={inspectionDate}
                    onChange={(e) => setInspectionDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  Inspection Time
                </label>
                <div className="relative">
                  <Clock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="time"
                    value={inspectionTime}
                    onChange={(e) => setInspectionTime(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  Week Reference
                </label>
                <input
                  type="text"
                  value={weekEnding}
                  onChange={(e) => setWeekEnding(e.target.value)}
                  placeholder="e.g. 2026-W40"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden uppercase"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  Inspector / Supervisor
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={inspectorName}
                    onChange={(e) => setInspectorName(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden uppercase"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  Site Operations Location
                </label>
                <input
                  type="text"
                  value={siteName}
                  onChange={(e) => setSiteName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden uppercase"
                />
              </div>
            </div>
          </div>

          {/* ACTIVE MACHINES INSPECTION CARDS LIST */}
          <div className="space-y-4">
            {machineEvaluations.map((m) => {
              const isExpanded = expandedMachines[m.id] !== false;
              const checkEntries = Object.entries(m.checks);

              let statusBadgeBg = 'bg-emerald-100 text-emerald-800 border-emerald-200';
              if (m.overallStatus === 'NEED ATTENTION') {
                statusBadgeBg = 'bg-amber-100 text-amber-800 border-amber-200';
              } else if (m.overallStatus === 'UNSAFE/FAIL') {
                statusBadgeBg = 'bg-rose-100 text-rose-800 border-rose-200';
              }

              return (
                <div 
                  key={m.id}
                  className="bg-white rounded-3xl border border-slate-200/90 shadow-xs overflow-hidden transition-all"
                >
                  {/* MACHINE CARD HEADER */}
                  <div className="p-4 sm:p-5 bg-slate-50/80 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => toggleExpandMachine(m.id)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors"
                      >
                        {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </button>

                      <div className="flex items-center gap-2.5">
                        <span className="px-2.5 py-1 rounded-xl text-[10px] font-black bg-slate-900 text-white tracking-widest uppercase">
                          MACHINE {String(m.displayIndex).padStart(2, '0')}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm sm:text-base font-black text-slate-900 uppercase tracking-tight">
                              {m.name}
                            </h3>
                            <span className="text-[10px] font-bold text-slate-400">
                              ({m.id})
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium">
                            Type: {m.type} · Serial: {m.serialNumber || 'SN-VERIFIED'} · Category: {m.category || 'General'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Machine Status Pill & Quick Action */}
                    <div className="flex items-center gap-2.5 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => handleSetMachineAllGood(m.id, m.name)}
                        className="px-2.5 py-1 rounded-xl text-[11px] font-bold bg-white text-emerald-700 hover:bg-emerald-50 border border-emerald-200 transition-colors flex items-center gap-1 shadow-2xs"
                        title="Set all checks for this machine to GOOD"
                      >
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>All Good</span>
                      </button>

                      <span className={`px-3 py-1 rounded-xl text-xs font-black tracking-wider border shadow-2xs ${statusBadgeBg}`}>
                        {m.overallStatus}
                      </span>
                    </div>
                  </div>

                  {/* MACHINE CHECKLIST BODY */}
                  {isExpanded && (
                    <div className="p-4 sm:p-6 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {checkEntries.map(([itemName, itemData]) => {
                          return (
                            <div 
                              key={itemName}
                              className={`p-3.5 rounded-2xl border transition-all ${
                                itemData.status === 'GOOD'
                                  ? 'bg-slate-50/60 border-slate-200/80'
                                  : itemData.status === 'NEED ATTENTION'
                                  ? 'bg-amber-50/50 border-amber-200'
                                  : itemData.status === 'UNSAFE/FAIL'
                                  ? 'bg-rose-50/50 border-rose-200'
                                  : 'bg-slate-100/50 border-slate-200'
                              }`}
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                <div className="space-y-0.5">
                                  <span className="font-bold text-xs text-slate-800">
                                    {itemName}
                                  </span>
                                </div>

                                {/* 4 Status Buttons */}
                                <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200/80 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleItemStatusChange(m.id, itemName, 'GOOD')}
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black transition-all ${
                                      itemData.status === 'GOOD'
                                        ? 'bg-emerald-600 text-white shadow-2xs'
                                        : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                  >
                                    GOOD
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleItemStatusChange(m.id, itemName, 'NEED ATTENTION')}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${
                                      itemData.status === 'NEED ATTENTION'
                                        ? 'bg-amber-500 text-white shadow-2xs'
                                        : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                  >
                                    ATTENTION
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleItemStatusChange(m.id, itemName, 'UNSAFE/FAIL')}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${
                                      itemData.status === 'UNSAFE/FAIL'
                                        ? 'bg-rose-600 text-white shadow-2xs'
                                        : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                  >
                                    UNSAFE
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleItemStatusChange(m.id, itemName, 'N/A')}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all ${
                                      itemData.status === 'N/A'
                                        ? 'bg-slate-600 text-white shadow-2xs'
                                        : 'text-slate-400 hover:text-slate-700'
                                    }`}
                                  >
                                    N/A
                                  </button>
                                </div>
                              </div>

                              {/* Optional observation/remarks for this item */}
                              <div className="mt-2.5 flex items-center gap-2">
                                <input
                                  type="text"
                                  placeholder="Observation / checkpoint remarks (optional)..."
                                  value={itemData.remarks || ''}
                                  onChange={(e) => handleItemRemarksChange(m.id, itemName, e.target.value)}
                                  className="w-full px-3 py-1.5 text-[11px] bg-white border border-slate-200 rounded-xl focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPhotoTarget({ machineId: m.id, item: itemName });
                                    photoInputRef.current?.click();
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-blue-600 bg-white border border-slate-200 rounded-xl hover:border-blue-400 shrink-0"
                                  title="Add Photo Proof"
                                >
                                  <Camera className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {/* Photo thumbnail if uploaded */}
                              {itemData.photo && (
                                <div className="mt-2 relative inline-block">
                                  <img 
                                    src={itemData.photo} 
                                    alt="Checkpoint" 
                                    className="w-14 h-14 object-cover rounded-xl border border-slate-200" 
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleItemRemarksChange(m.id, itemName, '')}
                                    className="absolute -top-1.5 -right-1.5 p-0.5 bg-rose-500 text-white rounded-full"
                                  >
                                    <XCircle className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {/* Machine overall notes */}
                      <div className="pt-2">
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Remarks for {m.name} (optional)
                        </label>
                        <input
                          type="text"
                          placeholder="Specific machine observations, maintenance notes, or area availability..."
                          value={machineRemarks[m.id] || ''}
                          onChange={(e) => setMachineRemarks(prev => ({ ...prev, [m.id]: e.target.value }))}
                          className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* SUPERVISOR DECLARATION & SIGNATURE SECTION */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-5">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                Supervisor Declaration & Verification
              </h3>
              <p className="text-xs text-slate-500">
                Official operational compliance declaration required before generating client verification report.
              </p>
            </div>

            {/* Dynamic Supervisor Declaration Banner */}
            <div className={`p-4 rounded-2xl border text-xs font-medium ${
              stats.unsafe > 0
                ? 'bg-rose-50 border-rose-200 text-rose-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 text-amber-600" />
                <span className="font-black uppercase tracking-wider text-[11px]">
                  SUPERVISOR DECLARATION:
                </span>
              </div>
              <p className="mt-1 font-semibold italic">
                {stats.unsafe > 0
                  ? '“Machine inspection completed. One or more machines require corrective action before safe operational use.”'
                  : '“All machines have been visually inspected and found to be in safe working condition for operational use.”'}
              </p>
            </div>

            {/* E-Signature Pad */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Overall Session Observations / Notes
                </label>
                <textarea
                  rows={4}
                  value={overallRemarks}
                  onChange={(e) => setOverallRemarks(e.target.value)}
                  placeholder="Enter overall notes regarding equipment bay, extension reels, storage condition..."
                  className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-2xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-600">
                    Checked By: {inspectorName} (Supervisor E-Signature)
                  </label>
                  {signatureData && (
                    <button
                      type="button"
                      onClick={() => setSignatureData('')}
                      className="text-[10px] text-rose-600 hover:underline font-bold"
                    >
                      Clear Signature
                    </button>
                  )}
                </div>

                {signatureData ? (
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col items-center justify-center">
                    <img src={signatureData} alt="Supervisor Signature" className="max-h-20" />
                    <span className="text-[10px] font-bold text-slate-400 mt-1 uppercase">
                      Digitally Verified · {inspectorName}
                    </span>
                  </div>
                ) : (
                  <div className="border border-dashed border-slate-300 rounded-2xl p-4 text-center bg-slate-50">
                    <SignaturePad onSave={(data) => setSignatureData(data)} />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* SAVE CONFIRMATION BANNER IF SUCCESS */}
          {saveStatus === 'SUCCESS' && (
            <div className="p-5 bg-emerald-50 border border-emerald-300 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-in fade-in duration-300">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-emerald-600 text-white rounded-xl">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-emerald-950">
                    ✓ COMPLETE INSPECTION ({activeMachines.length} MACHINES) SAVED SUCCESSFULLY!
                  </h4>
                  <p className="text-xs text-emerald-800">
                    Central database updated. Phone and laptop are synchronized in real-time.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenOnePageReport(lastSavedSession)}
                  className="px-4 py-2.5 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-md transition-all flex items-center gap-2"
                >
                  <FileText className="w-4 h-4" />
                  <span>Generate 1-Page A4 Report</span>
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3.5 py-2.5 rounded-xl text-xs font-bold bg-white text-emerald-800 hover:bg-emerald-100 border border-emerald-300 transition-colors"
                >
                  Start New Inspection
                </button>
              </div>
            </div>
          )}

          {/* ERROR NOTICE */}
          {saveStatus === 'ERROR' && (
            <div className="p-4 bg-rose-50 border border-rose-300 rounded-2xl flex items-center gap-3 text-rose-900 text-xs font-bold">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
              <span>Failed to save inspection session: {saveErrorMsg}</span>
            </div>
          )}

          {/* BOTTOM FIXED / STICKY ACTION BAR */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200/90 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-500">
                Ready to record complete inspection for all <strong className="text-slate-900">{activeMachines.length} machines</strong>:
              </span>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider ${
                sessionOverallStatus === 'GOOD' ? 'bg-emerald-100 text-emerald-800' :
                sessionOverallStatus === 'NEED ATTENTION' ? 'bg-amber-100 text-amber-800' :
                'bg-rose-100 text-rose-800'
              }`}>
                {sessionOverallStatus}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2.5 rounded-2xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                Reset All
              </button>

              <button
                type="button"
                onClick={() => handleOpenOnePageReport()}
                className="px-4 py-2.5 rounded-2xl text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors flex items-center gap-2"
                title="Preview 1-page A4 PDF for all machines"
              >
                <FileText className="w-4 h-4" />
                <span>Preview 1-Page A4 Report</span>
              </button>

              <button
                type="button"
                disabled={saveStatus === 'SAVING'}
                onClick={handleSaveCompleteInspection}
                className="px-6 py-2.5 rounded-2xl text-xs font-black text-white bg-blue-600 hover:bg-blue-700 shadow-lg shadow-blue-500/25 disabled:opacity-50 transition-all flex items-center gap-2 active:scale-95"
              >
                {saveStatus === 'SAVING' ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>SAVING COMPLETE INSPECTION...</span>
                  </>
                ) : (
                  <>
                    <CheckCheck className="w-4 h-4" />
                    <span>SAVE COMPLETE INSPECTION</span>
                  </>
                )}
              </button>
            </div>
          </div>

        </div>
      )}

      {/* TAB 2: INSPECTION HISTORY (ONE RECORD PER COMPLETE SESSION) */}
      {activeTab === 'HISTORY' && (
        <div className="space-y-6">
          {/* HISTORY CONTROLS & FILTER BAR */}
          <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-wider">
                  Visual Inspection Sessions History
                </h2>
                <p className="text-xs text-slate-500">
                  Each record represents a complete inspection session covering all machines.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleOpenOnePageReport()}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-blue-600 text-white hover:bg-blue-700 transition-colors flex items-center gap-1.5 shadow-xs"
                  title="Generate and preview the official 1-Page A4 PDF report"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>1-Page A4 PDF</span>
                </button>
                <button
                  onClick={exportHistoryExcel}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel Export</span>
                </button>
              </div>
            </div>

            {/* Quick Period Buttons */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {[
                { id: 'ALL', label: 'All Sessions' },
                { id: 'TODAY', label: 'Today' },
                { id: 'THIS_WEEK', label: 'This Week' },
                { id: 'THIS_MONTH', label: 'This Month' },
                { id: 'PREV_MONTH', label: 'Previous Month' },
                { id: 'CUSTOM', label: 'Custom Date' }
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setDateFilter(p.id as HistoryDateFilter)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all ${
                    dateFilter === p.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Custom Date Range if selected */}
            {dateFilter === 'CUSTOM' && (
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 font-bold">From:</span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 font-bold">To:</span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>
            )}

            {/* Search and Status Filters */}
            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
              <div className="relative w-full sm:flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search by session ID, inspector, equipment, or remarks..."
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full sm:w-auto px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-700"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="PASS">Pass / Good</option>
                  <option value="ATTENTION">Need Attention</option>
                  <option value="FAIL">Unsafe / Fail</option>
                </select>
              </div>
            </div>
          </div>

          {/* SESSIONS TABLE */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500 uppercase tracking-wider font-extrabold">
                    <th className="py-3 px-4">Date & Time</th>
                    <th className="py-3 px-4">Session ID</th>
                    <th className="py-3 px-4">Equipment Inspected</th>
                    <th className="py-3 px-4">Condition Breakdown</th>
                    <th className="py-3 px-4">Inspector</th>
                    <th className="py-3 px-4">Overall Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="text-center py-12 text-slate-400">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-500" />
                        <span>Loading inspection sessions from database...</span>
                      </td>
                    </tr>
                  ) : filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-12 text-slate-400">
                        <ClipboardCheck className="w-8 h-8 mx-auto mb-2 opacity-30" />
                        <p className="font-bold">No inspection sessions found.</p>
                        <p className="text-[11px] mt-0.5">Switch to "Inspect All" to log a new visual inspection session.</p>
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((session) => {
                      const total = session.totalMachines || session.machines?.length || 1;
                      const good = session.goodCount ?? session.machines?.filter((m: any) => m.overallStatus === 'GOOD' || m.overallStatus === 'PASS' || m.overallStatus === 'good').length ?? 0;
                      const attention = session.attentionCount ?? session.machines?.filter((m: any) => m.overallStatus === 'NEED ATTENTION' || m.overallStatus === 'ATTENTION' || m.overallStatus === 'need_attention').length ?? 0;
                      const unsafe = session.unsafeCount ?? session.machines?.filter((m: any) => m.overallStatus === 'UNSAFE/FAIL' || m.overallStatus === 'FAIL' || m.overallStatus === 'unsafe').length ?? 0;

                      return (
                        <tr key={session.inspectionId || session.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className="font-bold text-slate-900 block">{session.date}</span>
                            <span className="text-[10px] text-slate-400">{session.time || 'Complete session'}</span>
                          </td>
                          <td className="py-3 px-4 font-mono font-bold text-[11px] text-blue-600">
                            {session.inspectionId}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-slate-900">{total} Machines</span>
                            <span className="block text-[10px] text-slate-400 truncate max-w-xs">
                              {session.machines?.map((m: any) => m.machineName).slice(0, 3).join(', ')}
                              {total > 3 ? ` +${total - 3} more` : ''}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold border border-emerald-100">
                                {good} Good
                              </span>
                              {attention > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-bold border border-amber-100">
                                  {attention} Attn
                                </span>
                              )}
                              {unsafe > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 font-bold border border-rose-100">
                                  {unsafe} Unsafe
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-bold">
                            {session.inspector || session.supervisorName || BRAND.supervisorName}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              unsafe > 0 || session.overallStatus === 'FAIL' || session.overallStatus === 'UNSAFE/FAIL'
                                ? 'bg-rose-100 text-rose-800'
                                : attention > 0 || session.overallStatus === 'ATTENTION' || session.overallStatus === 'NEED ATTENTION'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}>
                              {session.overallStatus || (unsafe > 0 ? 'UNSAFE/FAIL' : attention > 0 ? 'NEED ATTENTION' : 'GOOD')}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => setViewingSession(session)}
                                className="p-2 rounded-xl bg-slate-100 hover:bg-blue-50 hover:text-blue-600 text-slate-600 transition-colors"
                                title="View Session Breakdown"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleOpenOnePageReport(session)}
                                className="p-2 rounded-xl bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-600 transition-colors"
                                title="Generate Official 1-Page A4 PDF Report"
                              >
                                <FileText className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => {
                                  const filename = `Machine_Visual_Inspection_${config?.siteName || 'MKS'}_${session.weekEnding || session.date}.pdf`;
                                  generateVisualInspectionReport(session, config, filename);
                                }}
                                className="p-2 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-600 text-slate-600 transition-colors"
                                title="Download PDF directly"
                              >
                                <Download className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => shareSessionWhatsApp(session)}
                                className="p-2 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-600 text-slate-600 transition-colors"
                                title="Share to WhatsApp"
                              >
                                <Share2 className="w-4 h-4" />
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
        </div>
      )}

      {/* DETAIL MODAL FOR A COMPLETE INSPECTION SESSION */}
      <AnimatePresence>
        {viewingSession && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/70 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
            >
              {/* Modal Header */}
              <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-600 text-white rounded-xl">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-slate-900">
                      Inspection Session: {viewingSession.inspectionId}
                    </h3>
                    <p className="text-xs text-slate-500 font-medium">
                      Date: {viewingSession.date} · Inspector: {viewingSession.inspector || viewingSession.supervisorName} · {viewingSession.machines?.length || 0} Equipment Evaluated
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setViewingSession(null)}
                  className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-xl transition-colors"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body: List of Evaluated Machines */}
              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-2xl bg-blue-50 text-blue-900 text-center font-bold">
                    <span className="text-[10px] uppercase text-blue-500 block">Total Machines</span>
                    <span className="text-lg">{viewingSession.totalMachines || viewingSession.machines?.length || 0}</span>
                  </div>
                  <div className="p-3 rounded-2xl bg-emerald-50 text-emerald-900 text-center font-bold">
                    <span className="text-[10px] uppercase text-emerald-600 block">Good Condition</span>
                    <span className="text-lg">
                      {viewingSession.goodCount ?? viewingSession.machines?.filter((m: any) => m.overallStatus === 'GOOD' || m.overallStatus === 'PASS' || m.overallStatus === 'good').length ?? 0}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-amber-50 text-amber-900 text-center font-bold">
                    <span className="text-[10px] uppercase text-amber-600 block">Need Attention</span>
                    <span className="text-lg">
                      {viewingSession.attentionCount ?? viewingSession.machines?.filter((m: any) => m.overallStatus === 'NEED ATTENTION' || m.overallStatus === 'ATTENTION' || m.overallStatus === 'need_attention').length ?? 0}
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-rose-50 text-rose-900 text-center font-bold">
                    <span className="text-[10px] uppercase text-rose-600 block">Unsafe / Fail</span>
                    <span className="text-lg">
                      {viewingSession.unsafeCount ?? viewingSession.machines?.filter((m: any) => m.overallStatus === 'UNSAFE/FAIL' || m.overallStatus === 'FAIL' || m.overallStatus === 'unsafe').length ?? 0}
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                    Equipment Checkpoints Breakdown
                  </h4>

                  {viewingSession.machines?.map((m: any, idx: number) => (
                    <div key={m.machineId || idx} className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-bold text-xs text-slate-900">
                          {idx + 1}. {m.machineName} ({m.machineId})
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          m.overallStatus === 'UNSAFE/FAIL' || m.overallStatus === 'FAIL' || m.overallStatus === 'unsafe'
                            ? 'bg-rose-100 text-rose-800'
                            : m.overallStatus === 'NEED ATTENTION' || m.overallStatus === 'ATTENTION' || m.overallStatus === 'need_attention'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {m.overallStatus}
                        </span>
                      </div>

                      {/* Items */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] pt-1">
                        {(m.items || []).map((it: any, iIdx: number) => (
                          <div key={iIdx} className="flex items-center justify-between p-2 bg-white rounded-xl border border-slate-100">
                            <span className="text-slate-700">{it.item}</span>
                            <span className={`font-bold ${
                              it.status === 'GOOD' || it.status === 'OK' ? 'text-emerald-600' :
                              it.status === 'NEED ATTENTION' ? 'text-amber-600' :
                              it.status === 'UNSAFE/FAIL' || it.status === 'NOT OK' ? 'text-rose-600' :
                              'text-slate-400'
                            }`}>
                              {it.status}
                            </span>
                          </div>
                        ))}
                      </div>

                      {m.remarks && (
                        <p className="text-[11px] text-slate-500 italic mt-2 bg-white p-2 rounded-xl border border-slate-100">
                          Remarks: {m.remarks}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Supervisor Signature */}
                {viewingSession.signature && (
                  <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 inline-block">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Supervisor Signature</span>
                    <img src={viewingSession.signature} alt="Signature" className="max-h-16" />
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-4 border-t border-slate-100 flex items-center justify-between bg-slate-50">
                <button
                  onClick={() => shareSessionWhatsApp(viewingSession)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-2"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>WhatsApp</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      setViewingSession(null);
                      handleOpenOnePageReport(viewingSession);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-black bg-blue-600 text-white hover:bg-blue-700 flex items-center gap-2"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Generate 1-Page A4 PDF</span>
                  </button>
                  <button
                    onClick={() => setViewingSession(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-200 text-slate-700 hover:bg-slate-300"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 1-PAGE A4 PDF PREVIEW MODAL */}
      <MachineInspectionPdfPreviewModal
        isOpen={showOnePagePreview}
        onClose={() => setShowOnePagePreview(false)}
        inspectionData={previewInspectionData}
        config={config}
        onRefreshData={() => handleOpenOnePageReport(previewInspectionData)}
      />
    </div>
  );
}
