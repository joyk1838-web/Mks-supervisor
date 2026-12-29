import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Users, 
  FileText, 
  MessageCircle, 
  Check, 
  Plus, 
  Trash2, 
  MapPin, 
  Search, 
  Calendar as CalendarIcon,
  Download,
  Building2,
  RefreshCcw,
  RotateCcw,
  AlertTriangle,
  PlusCircle,
  UserCheck,
  Copy
} from 'lucide-react';
import { COMPANY_SITE_INFO } from '../constants/management';
import { format, startOfDay, endOfDay, parseISO } from 'date-fns';
import { setDocument, subscribeToCollection, serverTimestamp, queryCollection, toDate, getCollection, saveDocumentVerified, ConcurrencyConflictError, triggerGlobalSyncRefresh, onAppForegroundOrSync } from '../services/db';
import { Attendance, WorkerAssignment, Staff, SystemConfig } from '../types';
import * as XLSX from 'xlsx';
import { generateAttendanceReport } from '../services/pdfService';
import { BRAND } from '../constants/brand';
import { auth } from '../lib/firebase';
import { deleteDocument } from '../services/db';
import { CANONICAL_MASTER_WORKERS } from '../constants/masterWorkers';
import { resetAttendanceHistoryRecords, syncCanonicalMasterWorkersToFirestore } from '../services/employeeService';
import { useSaveTransaction, SaveButton, SaveStatusBanner, DeleteConfirmModal } from './common/SaveActionControls';
import { useUnsavedChanges } from '../context/UnsavedChangesContext';
import { 
  getSystemToday, 
  getYesterdayKL, 
  getTomorrowKL, 
  formatDateKL, 
  formatAuditLastUpdated, 
  getBusinessDate, 
  APP_TIMEZONE 
} from '../utils/timezone';
import { getDeviceType } from '../utils/device';
import { ConflictResolutionModal, ConflictDetails } from './common/ConflictResolutionModal';

type AttendanceTab = 'DAILY' | 'HISTORY';

export type StatusOption = 
  | 'present' 
  | 'mc' 
  | 'upl' 
  | 'absent' 
  | 'off' 
  | 'emergency' 
  | 'support_in' 
  | 'support_out' 
  | 'al' 
  | 'rep'
  | 'off_day_ot'
  | 'other_site_ot'
  | 'buffer_support';

import { subscribeToConfig } from '../services/configService';

export default function AttendanceView() {
  const [activeTab, setActiveTab] = useState<AttendanceTab>('DAILY');
  const [activeStep, setActiveStep] = useState<'PRESENCE' | 'DEPLOYMENT'>('PRESENCE');
  const [config, setConfig] = useState<SystemConfig | null>(null);
  
  // Summary Counts
  const [counts, setCounts] = useState({
    present: 0,
    mc: 0,
    al: 0,
    rep: 0,
    upl: 0,
    absent: 0,
    offDayOT: 0,
    otherSiteOT: 0,
    bufferSupport: 0,
    emergency: 0,
    supportIn: 0,
    supportOut: 0,
    off: 0,
    totalBuffer: 0,
    unavailableBuffer: 0,
    bufferRemaining: 0
  });
  
  const [staffStatus, setStaffStatus] = useState<Record<string, StatusOption>>({});
  const [staffDeployment, setStaffDeployment] = useState<Record<string, string[]>>({});
  const [staffDestinations, setStaffDestinations] = useState<Record<string, string>>({});
  const [staffOT, setStaffOT] = useState<Record<string, boolean>>({});
  
  const [workers, setWorkers] = useState<WorkerAssignment[]>([]);
  const [remarks, setRemarks] = useState('');
  const [isSaved, setIsSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(() => getSystemToday());
  const [currentAttendanceDoc, setCurrentAttendanceDoc] = useState<Attendance | null>(null);
  const [loadedUpdatedAt, setLoadedUpdatedAt] = useState<any>(null);
  const [conflictData, setConflictData] = useState<ConflictDetails | null>(null);
  const [showConflictModal, setShowConflictModal] = useState(false);
  const [history, setHistory] = useState<Attendance[]>([]);
  const [historySearch, setHistorySearch] = useState('');
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const { setHasUnsavedChanges, registerSaveHandler, registerDiscardHandler } = useUnsavedChanges();

  const targetManpower = config?.targetPax || 12;

  // Save Transaction Hook with Conflict Protection
  const { 
    status: saveStatus, 
    executeSave, 
    retrySave, 
    errorMessage 
  } = useSaveTransaction(async () => {
    const workersList: WorkerAssignment[] = staffList.map(s => ({
      staffId: s.id,
      name: s.name,
      status: staffStatus[s.id] || (s.isBuffer ? 'off' : 'present'),
      areas: staffDeployment[s.id] || [],
      assignmentType: s.isBuffer ? 'Buffer' : 'Regular',
      destinationSite: staffDestinations[s.id] || '',
      isOT: staffOT[s.id] || false
    }));

    const onsiteWorkers = staffList.filter(s => {
      const st = staffStatus[s.id] || (s.isBuffer ? 'off' : 'present');
      return ['present', 'support_in', 'emergency'].includes(st);
    });
    const malePax = onsiteWorkers.filter(w => !w.isFemale).length;
    const femalePax = onsiteWorkers.filter(w => w.isFemale).length;
    const totalOnsite = counts.present + counts.emergency + counts.supportIn;
    const shortPax = Math.max(0, targetManpower - totalOnsite);
    const dayStr = selectedDate ? format(parseISO(selectedDate), 'EEEE').toUpperCase() : '';
    const bufferStaff = staffList.filter(s => s.isBuffer);
    const unavailableBufferCount = bufferStaff.filter(s => ['mc', 'upl', 'absent', 'al'].includes(staffStatus[s.id])).length;

    const payload = {
      date: selectedDate,
      attendanceDate: selectedDate,
      businessDate: selectedDate,
      day: dayStr,
      male: malePax,
      female: femalePax,
      total: totalOnsite,
      short: shortPax,
      present: counts.present,
      mc: staffList.filter(s => staffStatus[s.id] === 'mc').length,
      absent: staffList.filter(s => staffStatus[s.id] === 'absent').length,
      upl: staffList.filter(s => staffStatus[s.id] === 'upl').length,
      al: staffList.filter(s => staffStatus[s.id] === 'al').length,
      rep: staffList.filter(s => staffStatus[s.id] === 'rep').length,
      offDay: staffList.filter(s => staffStatus[s.id] === 'off').length,
      emergency: staffList.filter(s => staffStatus[s.id] === 'emergency').length,
      supportIn: staffList.filter(s => staffStatus[s.id] === 'support_in').length,
      supportOut: staffList.filter(s => staffStatus[s.id] === 'support_out').length,
      totalBuffer: counts.totalBuffer,
      bufferRemaining: counts.bufferRemaining,
      unavailableBuffer: unavailableBufferCount,
      totalStaff: staffList.length,
      workers: workersList,
      remarks,
      updatedAt: serverTimestamp(),
      updatedDevice: getDeviceType(),
      updatedBy: BRAND.supervisorName
    };

    try {
      const res = await saveDocumentVerified('attendance', selectedDate, payload, {
        module: 'Attendance',
        action: 'UPDATE',
        user: BRAND.supervisorName,
        details: `Saved attendance deployment for ${selectedDate} (${totalOnsite} onsite)`,
        loadedUpdatedAt: loadedUpdatedAt
      });

      setIsDirty(false);
      setHasUnsavedChanges(false);
      setLoadedUpdatedAt(res.data?.updatedAt || new Date());
      setCurrentAttendanceDoc(res.data as Attendance);
      triggerGlobalSyncRefresh();
      return res;
    } catch (err: any) {
      if (err instanceof ConcurrencyConflictError) {
        setConflictData({
          remoteData: err.remoteData,
          remoteUpdatedAt: err.remoteUpdatedAt,
          remoteUpdatedBy: err.remoteUpdatedBy,
          remoteDevice: err.remoteDevice,
          localData: payload,
          recordTitle: `Daily Attendance for ${formatDateKL(selectedDate, 'display')}`
        });
        setShowConflictModal(true);
        throw new Error('This record was updated from another device.');
      }
      throw err;
    }
  });

  const handleRefreshConflict = () => {
    if (conflictData?.remoteData) {
      const r = conflictData.remoteData;
      const newStatus: Record<string, any> = {};
      const newDeployment: Record<string, string[]> = {};
      const newDests: Record<string, string> = {};
      const newOT: Record<string, boolean> = {};

      r.workers?.forEach((w: any) => {
        newStatus[w.staffId] = w.status;
        newDeployment[w.staffId] = w.areas || [];
        if (w.destinationSite) newDests[w.staffId] = w.destinationSite;
        newOT[w.staffId] = !!w.isOT;
      });

      setStaffStatus(newStatus);
      setStaffDeployment(newDeployment);
      setStaffDestinations(newDests);
      setStaffOT(newOT);
      setRemarks(r.remarks || '');
      setLoadedUpdatedAt(r.updatedAt);
      setCurrentAttendanceDoc(r);
      setIsDirty(false);
      setHasUnsavedChanges(false);
      setShowConflictModal(false);
      setConflictData(null);
    }
  };

  const handleForceOverwriteConflict = async () => {
    if (!conflictData?.localData) return;
    try {
      const res = await saveDocumentVerified('attendance', selectedDate, conflictData.localData, {
        module: 'Attendance',
        action: 'UPDATE',
        user: BRAND.supervisorName,
        details: `Forced attendance overwrite for ${selectedDate}`,
        forceOverwrite: true
      });
      setIsDirty(false);
      setHasUnsavedChanges(false);
      setLoadedUpdatedAt(res.data?.updatedAt || new Date());
      setCurrentAttendanceDoc(res.data as Attendance);
      triggerGlobalSyncRefresh();
      setShowConflictModal(false);
      setConflictData(null);
    } catch (err: any) {
      console.error('Failed force overwrite:', err);
    }
  };

  // Register navigation handlers
  useEffect(() => {
    if (isDirty) {
      registerSaveHandler(async () => {
        return await executeSave();
      });
      registerDiscardHandler(() => {
        setIsDirty(false);
        setHasUnsavedChanges(false);
      });
    }
  }, [isDirty, executeSave, registerSaveHandler, registerDiscardHandler, setHasUnsavedChanges]);

  // Load config
  useEffect(() => {
    const unsub = subscribeToConfig(setConfig);
    return () => unsub();
  }, []);

  // Sync summary counts whenever staffStatus or staffList changes
  useEffect(() => {
    const totalBuffer = staffList.filter(s => s.isBuffer).length;
    const regularStaff = staffList.filter(s => !s.isBuffer);
    const bufferStaff = staffList.filter(s => s.isBuffer);

    const supportInCount = staffList.filter(s => ['support_in', 'buffer_support'].includes(staffStatus[s.id])).length;
    const unavailableBufferCount = bufferStaff.filter(s => ['mc', 'upl', 'absent', 'al'].includes(staffStatus[s.id])).length;
    const offDayOTCount = staffList.filter(s => staffStatus[s.id] === 'off_day_ot').length;
    const otherSiteOTCount = staffList.filter(s => staffStatus[s.id] === 'other_site_ot').length;
    const bufferSupportCount = staffList.filter(s => ['buffer_support', 'support_in'].includes(staffStatus[s.id])).length;

    setCounts({
      present: regularStaff.filter(s => staffStatus[s.id] === 'present').length,
      mc: staffList.filter(s => staffStatus[s.id] === 'mc').length,
      al: staffList.filter(s => staffStatus[s.id] === 'al').length,
      rep: staffList.filter(s => staffStatus[s.id] === 'rep').length,
      upl: staffList.filter(s => staffStatus[s.id] === 'upl').length,
      absent: staffList.filter(s => staffStatus[s.id] === 'absent').length,
      offDayOT: offDayOTCount,
      otherSiteOT: otherSiteOTCount,
      bufferSupport: bufferSupportCount,
      emergency: staffList.filter(s => staffStatus[s.id] === 'emergency').length,
      supportIn: supportInCount,
      supportOut: staffList.filter(s => staffStatus[s.id] === 'support_out').length,
      off: staffList.filter(s => staffStatus[s.id] === 'off').length,
      totalBuffer,
      unavailableBuffer: unavailableBufferCount,
      bufferRemaining: totalBuffer - supportInCount - unavailableBufferCount
    });
  }, [staffStatus, staffList]);

  useEffect(() => {
    const loadData = async () => {
      let s = await getCollection('staff');
      let activeStaff = (s as Staff[]).filter(x => x.isActive);
      if (activeStaff.length === 0) {
        for (const worker of CANONICAL_MASTER_WORKERS) {
          await setDocument('staff', worker.id, {
            id: worker.id,
            name: worker.name,
            employeeId: worker.employeeId,
            standardArea: worker.standardArea,
            isFemale: worker.isFemale,
            isBuffer: worker.isBuffer,
            isHelper: worker.isHelper,
            isActive: worker.isActive,
            department: worker.department,
            position: worker.position,
            createdAt: serverTimestamp()
          });
        }
        s = await getCollection('staff');
        activeStaff = (s as Staff[]).filter(x => x.isActive);
        triggerGlobalSyncRefresh();
      }
      setStaffList(activeStaff);
      
      setStaffStatus(prev => {
        const next = { ...prev };
        activeStaff.forEach(st => {
          if (!next[st.id]) next[st.id] = st.isBuffer ? 'off' : 'present';
        });
        return next;
      });
    };
    loadData();

    const unsub = subscribeToCollection('staff', (data) => {
      const activeStaff = (data as Staff[]).filter(s => s.isActive);
      setStaffList(activeStaff);
      setLoading(false);
    });
    return () => unsub();
  }, []);

  // Cross-device sync & foreground listener
  useEffect(() => {
    const unsubSync = onAppForegroundOrSync(() => {
      if (!isDirty) {
        getCollection('attendance').then(data => {
          const sorted = (data as Attendance[]).sort((a, b) => 
            new Date(b.date).getTime() - new Date(a.date).getTime()
          );
          setHistory(sorted);
          const dayData = sorted.find(a => 
            (a.businessDate || a.attendanceDate || a.date) === selectedDate || a.id === selectedDate
          );
          if (dayData) {
            setCurrentAttendanceDoc(dayData);
            setLoadedUpdatedAt(dayData.updatedAt);
          }
        });
      }
    });
    return () => unsubSync();
  }, [selectedDate, isDirty]);

  // Load Attendance Data
  useEffect(() => {
    const unsub = subscribeToCollection('attendance', (data) => {
      const sorted = (data as Attendance[]).sort((a, b) => 
        new Date(b.date).getTime() - new Date(a.date).getTime()
      );
      setHistory(sorted);
      
      const dayData = sorted.find(a => 
        (a.businessDate || a.attendanceDate || a.date) === selectedDate || a.id === selectedDate
      );
      if (dayData) {
        setCurrentAttendanceDoc(dayData);
      } else {
        setCurrentAttendanceDoc(null);
      }

      if (!isDirty) {
        if (dayData) {
          setLoadedUpdatedAt(dayData.updatedAt);
          const newStatus: Record<string, any> = {};
          const newDeployment: Record<string, string[]> = {};
          const newDests: Record<string, string> = {};
          const newOT: Record<string, boolean> = {};
          
          dayData.workers?.forEach(w => {
            newStatus[w.staffId] = w.status;
            newDeployment[w.staffId] = w.areas || [];
            if (w.destinationSite) newDests[w.staffId] = w.destinationSite;
            newOT[w.staffId] = !!w.isOT;
          });
          
          setStaffStatus(newStatus);
          setStaffDeployment(newDeployment);
          setStaffDestinations(newDests);
          setStaffOT(newOT);
          setRemarks(dayData.remarks || '');
        } else {
          setLoadedUpdatedAt(null);
          setStaffStatus(prev => {
            const next = { ...prev };
            staffList.forEach(s => next[s.id] = s.isBuffer ? 'off' : 'present');
            return next;
          });
          setStaffDeployment({});
          setRemarks('All manpower deployed as planned. No major absenteeism reported.');
        }
      }
      setLoading(false);
    });
    return () => unsub();
  }, [selectedDate, staffList.length, isDirty]);

  const toggleStatus = (staffId: string, status: StatusOption) => {
    setIsDirty(true);
    setHasUnsavedChanges(true);
    setStaffStatus(prev => ({ ...prev, [staffId]: status }));
    if (!['present', 'support_in', 'emergency'].includes(status)) {
      setStaffDeployment(prev => {
        const next = { ...prev };
        delete next[staffId];
        return next;
      });
    }
  };

  const setDestination = (staffId: string, dest: string) => {
    setIsDirty(true);
    setHasUnsavedChanges(true);
    setStaffDestinations(prev => ({ ...prev, [staffId]: dest }));
  };

  const toggleDeployment = (staffId: string, area: string) => {
    setIsDirty(true);
    setHasUnsavedChanges(true);
    setStaffDeployment(prev => {
      const current = prev[staffId] || [];
      if (current.includes(area)) {
        return { ...prev, [staffId]: current.filter(a => a !== area) };
      } else {
        return { ...prev, [staffId]: [...current, area] };
      }
    });
  };

  const copyYesterdayDeployment = () => {
    const lastReport = history.find(h => h.date !== selectedDate);
    if (lastReport && lastReport.workers) {
      const prevDeployment: Record<string, string[]> = {};
      lastReport.workers.forEach(w => {
        if (w.staffId && w.status === 'present') {
          prevDeployment[w.staffId] = w.areas || [];
        }
      });
      setStaffDeployment(prevDeployment);
      setIsDirty(true);
      setHasUnsavedChanges(true);
    }
  };

  const onsitePax = (counts.present + counts.emergency + counts.supportIn);
  const manpowerStatus = onsitePax < targetManpower ? 'shortage' : onsitePax > targetManpower ? 'overstaff' : 'perfect';

  const onsiteWorkers = staffList.filter(s => {
    const st = staffStatus[s.id] || (s.isBuffer ? 'off' : 'present');
    return ['present', 'support_in', 'emergency'].includes(st);
  });
  const malePax = onsiteWorkers.filter(w => !w.isFemale).length;
  const femalePax = onsiteWorkers.filter(w => w.isFemale).length;
  const shortPax = Math.max(0, targetManpower - onsitePax);
  const dayName = selectedDate ? format(parseISO(selectedDate), 'EEEE').toUpperCase() : '';

  const exportPDF = () => {
    const workersList: WorkerAssignment[] = staffList.map(s => ({
      staffId: s.id,
      name: s.name,
      status: staffStatus[s.id] || 'present',
      areas: staffDeployment[s.id] || [],
      destinationSite: staffDestinations[s.id] || '',
      isFemale: s.isFemale,
      assignmentType: s.isBuffer ? 'Buffer' : 'Regular'
    }));

    generateAttendanceReport({
      id: selectedDate,
      date: selectedDate,
      ...counts,
      totalStaff: staffList.length,
      workers: workersList,
      remarks,
      offDay: counts.off 
    }, config);
  };

  const exportExcel = () => {
    const summary = [
      { Category: 'Date', Count: selectedDate },
      { Category: 'Present', Count: counts.present },
      { Category: 'MC', Count: counts.mc },
      { Category: 'Absent', Count: counts.absent },
      { Category: 'UPL', Count: counts.upl },
      { Category: 'Support IN', Count: counts.supportIn },
      { Category: 'Support OUT', Count: counts.supportOut },
      { Category: 'Emergency', Count: counts.emergency },
      { Category: 'Off Day', Count: counts.off },
      { Category: 'Total Registered', Count: staffList.length },
      { Category: 'Target Onsite', Count: targetManpower },
      { Category: 'Actual Onsite', Count: onsitePax }
    ];

    const workerData = staffList.map(s => ({
      'Worker Name': s.name,
      'Areas': (staffDeployment[s.id] || []).join(', '),
      'Status': staffStatus[s.id].toUpperCase().replace('_', ' '),
      'Destination': staffDestinations[s.id] || '-',
      'Type': s.isBuffer ? 'Buffer' : 'Regular'
    }));

    const wb = XLSX.utils.book_new();
    const wsSummary = XLSX.utils.json_to_sheet(summary);
    const wsWorkers = XLSX.utils.json_to_sheet(workerData);
    XLSX.utils.book_append_sheet(wb, wsSummary, "Summary");
    XLSX.utils.book_append_sheet(wb, wsWorkers, "Workers");
    XLSX.writeFile(wb, `MKS_Attendance_${selectedDate}.xlsx`);
  };

  const handleConfirmReset = () => {
    const resetStatus: Record<string, StatusOption> = {};
    staffList.forEach(s => resetStatus[s.id] = s.isBuffer ? 'off' : 'present');
    setStaffStatus(resetStatus);
    setStaffDeployment({});
    setStaffDestinations({});
    setRemarks('');
    setIsDirty(true);
    setHasUnsavedChanges(true);
    setShowResetModal(false);
  };

  const buildAttendanceWhatsAppText = () => {
    const workersList: WorkerAssignment[] = staffList.map(s => ({
      staffId: s.id,
      name: s.name,
      status: staffStatus[s.id] || (s.isBuffer ? 'off' : 'present'),
      areas: staffDeployment[s.id] || [],
      assignmentType: s.isBuffer ? 'Buffer' : 'Regular',
      destinationSite: staffDestinations[s.id] || '',
      isFemale: s.isFemale,
      isHelper: s.isHelper,
      isOT: staffOT[s.id] || false
    }));

    const dateStr = format(parseISO(selectedDate), 'dd/MM/yyyy');
    const dayStr = format(parseISO(selectedDate), 'EEEE').toUpperCase();
    const onsite = workersList.filter(w => ['present', 'support_in', 'emergency'].includes(w.status));

    let text = `${COMPANY_SITE_INFO.companyName} — ${COMPANY_SITE_INFO.clientSite}\n`;
    text += `${dateStr} (Daily Attendance) ${dayStr}\n`;
    text += `Team Structure: ${COMPANY_SITE_INFO.teamTarget.maleCleaners} Male + ${COMPANY_SITE_INFO.teamTarget.femaleCleaners} Female + ${COMPANY_SITE_INFO.teamTarget.supervisor} Supervisor = ${COMPANY_SITE_INFO.teamTarget.totalManpower}\n\n`;

    const maleCount = onsite.filter(w => !w.isFemale).length;
    const femaleCount = onsite.filter(w => w.isFemale).length;

    text += `MALE ----- ${maleCount}\n`;
    text += `FEMALE --- ${femaleCount}\n\n`;

    const shortCount = Math.max(0, targetManpower - onsite.length);
    text += `Total --- ${onsite.length} (Short -- ${shortCount})\n`;

    const getStatusNames = (status: string) => {
      const filtered = workersList.filter(w => w.status === status);
      if (filtered.length === 0) return '-';
      return filtered.map(w => w.name.toUpperCase()).join(', ');
    };

    text += `MC ---- ${getStatusNames('mc')}\n`;
    text += `ABS --- ${getStatusNames('absent')}\n`;
    text += `UPL --- ${getStatusNames('upl')}\n`;
    text += `AL ---- ${getStatusNames('al')}\n`;
    text += `REP --- ${getStatusNames('rep')}\n\n`;

    text += `WORK ALLOCATION\n\n`;

    onsite.forEach((w, i) => {
      text += `${i + 1}) ${w.name.toUpperCase()}\n`;
      let location = w.areas.join(' / ');
      if (w.status === 'support_in') {
        location = `Support at ${location || 'Onsite'}`;
      }
      text += `${location || 'General'}\n\n`;
    });

    return text;
  };

  const copyAttendanceReport = () => {
    const text = buildAttendanceWhatsAppText();
    navigator.clipboard.writeText(text).then(() => {
      setCopiedMsg('Attendance report copied to clipboard.');
      setTimeout(() => setCopiedMsg(null), 2500);
    }).catch(() => {
      setCopiedMsg('Unable to access clipboard — please use Share WhatsApp.');
      setTimeout(() => setCopiedMsg(null), 3000);
    });
  };

  const shareWhatsApp = () => {
    const text = buildAttendanceWhatsAppText();
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMsg('Copied & opened WhatsApp share.');
    setTimeout(() => setCopiedMsg(null), 2500);
    const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-8 pb-12">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <section>
          <div className="flex items-center gap-3">
            <h2 className="text-3xl font-bold text-brand-900">Attendance & Allocation</h2>
            <button 
              onClick={() => {
                // If we want to strictly use onNavigate, we'd need to pass it down.
                // However, we can also just trigger a custom event or use a ref.
                // For now, let's assume the user knows it's in settings, but we can 
                // add a hint or button if we pass the navigation prop.
                window.location.hash = 'settings'; // Rough hack if using hash routing, but we are using state.
                // Let's just add a note for now or if we can, pass setActiveTab down.
              }}
              className="hidden" // Placeholder until we decide how to navigate
            ></button>
          </div>
          <p className="text-slate-500 font-medium">Professional staff tracking and area deployment.</p>
        </section>
        
        <div className="flex items-center gap-4">
          <div className="flex bg-white p-1 rounded-2xl shadow-subtle border border-slate-100">
            {[
              { id: 'DAILY', label: 'Today Tracking', icon: Users },
              { id: 'HISTORY', label: 'History Logs', icon: FileText }
            ].map((tab) => (
              <button 
                key={tab.id}
                onClick={() => setActiveTab(tab.id as AttendanceTab)}
                className={`px-6 py-2.5 rounded-xl font-bold text-xs transition-all flex items-center gap-2 ${activeTab === tab.id ? 'bg-brand-900 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {activeTab === 'DAILY' && (
        <div className="grid lg:grid-cols-12 gap-8">
          {/* LEFT: Summary & Date */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white p-6 rounded-[32px] shadow-subtle border border-slate-100 space-y-6">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">Attendance Health</h3>
                <div className="flex gap-2">
                  <button 
                    onClick={() => {
                      setStaffDeployment({});
                      setRemarks('All manpower deployed as planned. No major absenteeism reported.');
                    }}
                    title="Reset Smart Data"
                    className="p-2 bg-rose-50 text-rose-600 rounded-lg hover:bg-rose-100 transition-all border border-rose-100"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Manpower Meter */}
              <div className={`p-4 rounded-2xl border-2 transition-all ${
                manpowerStatus === 'shortage' ? 'bg-rose-50 border-rose-200' :
                manpowerStatus === 'overstaff' ? 'bg-amber-50 border-amber-200' :
                'bg-emerald-50 border-emerald-200'
              }`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-slate-500">Live Onsite</p>
                    <h3 className="text-xs font-black text-slate-800">
                      {manpowerStatus === 'shortage' ? 'Shortage Alert' : 'Target Achieved'}
                    </h3>
                  </div>
                  <div className="text-right">
                    <span className="text-xl font-black text-slate-800">{onsitePax}</span>
                    <span className="text-[10px] font-bold text-slate-400"> / {config?.targetPax || 12}</span>
                  </div>
                </div>
              </div>

              {/* Central Timezone Business Date Selector & Quick Pickers */}
              <div className="space-y-2">
                <div className="flex justify-between items-center bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80">
                  <div className="flex items-center gap-2">
                    <CalendarIcon className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">Business Date</div>
                      <div className="text-xs font-bold text-slate-800">{formatDateKL(selectedDate, 'display')}</div>
                    </div>
                  </div>
                  <input 
                    type="date"
                    className="bg-white border border-slate-200 rounded-xl px-2 py-1 text-xs font-mono font-bold text-slate-800 shadow-xs focus:ring-2 focus:ring-blue-500 focus:outline-none"
                    value={selectedDate}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSelectedDate(e.target.value);
                      }
                    }}
                  />
                </div>

                {/* Quick Date Buttons strictly in Asia/Kuala_Lumpur */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDate(getYesterdayKL())}
                    className={`py-1.5 px-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                      selectedDate === getYesterdayKL()
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Yesterday
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDate(getSystemToday())}
                    className={`py-1.5 px-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                      selectedDate === getSystemToday()
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-blue-700 border-blue-200 hover:bg-blue-50 font-black'
                    }`}
                  >
                    Today (MYT)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDate(getTomorrowKL())}
                    className={`py-1.5 px-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                      selectedDate === getTomorrowKL()
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Tomorrow
                  </button>
                </div>

                {/* Last Updated & Device Info */}
                <div className="p-2.5 bg-slate-50 border border-slate-100 rounded-xl text-[10px] text-slate-500 space-y-1">
                  <div className="flex items-center justify-between font-medium">
                    <span>{formatAuditLastUpdated(currentAttendanceDoc?.updatedAt, currentAttendanceDoc?.updatedBy || BRAND.supervisorName, currentAttendanceDoc?.updatedDevice)}</span>
                  </div>
                  <div className="flex items-center justify-between text-[9px] text-slate-400">
                    <span>Session: {getDeviceType()}</span>
                    <span>Zone: {APP_TIMEZONE}</span>
                  </div>
                </div>
              </div>

              {/* Step Navigation */}
              <div className="flex p-1 bg-slate-50 rounded-2xl">
                <button 
                  onClick={() => setActiveStep('PRESENCE')}
                  className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${activeStep === 'PRESENCE' ? 'bg-white text-brand-900 shadow-sm' : 'text-slate-400'}`}
                >
                  Step 1: Presence
                </button>
                <button 
                  onClick={() => setActiveStep('DEPLOYMENT')}
                  className={`flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${activeStep === 'DEPLOYMENT' ? 'bg-white text-brand-900 shadow-sm' : 'text-slate-400'}`}
                >
                  Step 2: Deployment
                </button>
              </div>

              {/* Canonical Daily Attendance Breakdown */}
              <div className="space-y-3">
                {/* Standard Team Composition Bar */}
                <div className="p-2.5 bg-slate-900 text-white rounded-2xl text-[10px] font-bold flex items-center justify-between gap-2">
                  <span className="text-blue-300 uppercase tracking-wider">Target Structure</span>
                  <span className="font-mono tabular-nums">
                    {COMPANY_SITE_INFO.teamTarget.maleCleaners}M + {COMPANY_SITE_INFO.teamTarget.femaleCleaners}F + {COMPANY_SITE_INFO.teamTarget.supervisor} Sup = {COMPANY_SITE_INFO.teamTarget.totalManpower}
                  </span>
                </div>

                {/* Row 1: Demographics & Target */}
                <div className="grid grid-cols-4 gap-2">
                  <div className="p-2.5 bg-blue-50/70 rounded-2xl border border-blue-100 text-center">
                    <p className="text-[8px] font-black text-blue-600 uppercase tracking-wider">Male</p>
                    <p className="text-lg font-black text-blue-800">{malePax}</p>
                  </div>
                  <div className="p-2.5 bg-pink-50/70 rounded-2xl border border-pink-100 text-center">
                    <p className="text-[8px] font-black text-pink-600 uppercase tracking-wider">Female</p>
                    <p className="text-lg font-black text-pink-800">{femalePax}</p>
                  </div>
                  <div className="p-2.5 bg-emerald-50 rounded-2xl border border-emerald-100 text-center">
                    <p className="text-[8px] font-black text-emerald-600 uppercase tracking-wider">Total</p>
                    <p className="text-lg font-black text-emerald-800">{onsitePax}</p>
                  </div>
                  <div className="p-2.5 bg-rose-50 rounded-2xl border border-rose-100 text-center">
                    <p className="text-[8px] font-black text-rose-600 uppercase tracking-wider">Short</p>
                    <p className="text-lg font-black text-rose-800">{shortPax}</p>
                  </div>
                </div>

                {/* Row 2: Status Breakdown (MC, ABS, UPL, AL, REP) */}
                <div className="grid grid-cols-5 gap-1.5">
                  <div className="p-2 bg-amber-50/60 rounded-xl border border-amber-150 text-center">
                    <p className="text-[8px] font-black text-amber-600 uppercase">MC</p>
                    <p className="text-sm font-black text-amber-800">{counts.mc}</p>
                  </div>
                  <div className="p-2 bg-rose-50/60 rounded-xl border border-rose-150 text-center">
                    <p className="text-[8px] font-black text-rose-600 uppercase">ABS</p>
                    <p className="text-sm font-black text-rose-800">{counts.absent}</p>
                  </div>
                  <div className="p-2 bg-orange-50/60 rounded-xl border border-orange-150 text-center">
                    <p className="text-[8px] font-black text-orange-600 uppercase">UPL</p>
                    <p className="text-sm font-black text-orange-800">{counts.upl}</p>
                  </div>
                  <div className="p-2 bg-purple-50/60 rounded-xl border border-purple-150 text-center">
                    <p className="text-[8px] font-black text-purple-600 uppercase">AL</p>
                    <p className="text-sm font-black text-purple-800">{counts.al}</p>
                  </div>
                  <div className="p-2 bg-teal-50/60 rounded-xl border border-teal-150 text-center">
                    <p className="text-[8px] font-black text-teal-600 uppercase">REP</p>
                    <p className="text-sm font-black text-teal-800">{counts.rep}</p>
                  </div>
                </div>

                {/* Row 3: Work Allocation & Buffer */}
                <div className="p-3 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="text-[9px] font-black uppercase tracking-wider text-slate-500 flex justify-between">
                    <span>Work Allocation</span>
                    <span>Buffer Manpower</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5 text-center">
                    <div className="p-1.5 bg-white rounded-xl border border-slate-150">
                      <p className="text-[7px] font-bold text-blue-600 uppercase">Supp IN</p>
                      <p className="text-xs font-black text-slate-800">{counts.supportIn}</p>
                    </div>
                    <div className="p-1.5 bg-white rounded-xl border border-slate-150">
                      <p className="text-[7px] font-bold text-blue-600 uppercase">Supp OUT</p>
                      <p className="text-xs font-black text-slate-800">{counts.supportOut}</p>
                    </div>
                    <div className="p-1.5 bg-white rounded-xl border border-slate-150">
                      <p className="text-[7px] font-bold text-slate-500 uppercase">Buffer</p>
                      <p className="text-xs font-black text-slate-800">{counts.totalBuffer}</p>
                    </div>
                    <div className="p-1.5 bg-white rounded-xl border border-slate-150">
                      <p className="text-[7px] font-bold text-rose-500 uppercase">Unavail</p>
                      <p className="text-xs font-black text-rose-700">{counts.unavailableBuffer}</p>
                    </div>
                    <div className="p-1.5 bg-white rounded-xl border border-slate-150">
                      <p className="text-[7px] font-bold text-emerald-600 uppercase">Avail</p>
                      <p className="text-xs font-black text-emerald-700">{counts.bufferRemaining}</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-4 pt-4 border-t border-slate-100">
                {isDirty && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-between text-xs text-amber-900 font-bold">
                    <span>⚠ You have unsaved changes</span>
                    <span className="text-[10px] text-amber-700 uppercase tracking-wider font-semibold">Click Save & Publish</span>
                  </div>
                )}

                <SaveButton
                  status={saveStatus}
                  onClick={executeSave}
                  idleLabel="Save & Publish"
                  savingLabel="Saving to Database..."
                  savedLabel="✓ Saved to Database"
                  errorLabel="✕ Can't Save (Click to Retry)"
                  className="w-full py-4 rounded-2xl text-sm"
                />

                <SaveStatusBanner
                  status={saveStatus}
                  errorMessage={errorMessage}
                  onRetry={retrySave}
                />
                
                <div className="grid grid-cols-3 gap-2">
                  <button onClick={exportPDF} className="p-3 bg-white border border-slate-100 rounded-xl text-[10px] font-black uppercase text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap">
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  <button onClick={copyAttendanceReport} className="p-3 bg-white border border-slate-100 rounded-xl text-[10px] font-black uppercase text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 whitespace-nowrap">
                    <Copy className="w-3.5 h-3.5" /> Copy
                  </button>
                  <button onClick={shareWhatsApp} className="p-3 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-[10px] font-black uppercase text-white flex items-center justify-center gap-1.5 whitespace-nowrap">
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </button>
                </div>
                {copiedMsg && (
                  <p className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 text-center">
                    {copiedMsg}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: Deployment Logic */}
          <div className="lg:col-span-8">
            <AnimatePresence mode="wait">
              {activeStep === 'PRESENCE' ? (
                <motion.div 
                  key="presence"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="bg-white p-6 rounded-[32px] shadow-subtle border border-slate-100"
                >
                  <div className="flex items-center justify-between mb-8">
                    <div>
                      <h3 className="font-bold text-slate-800 text-xl">Staff Presence List</h3>
                      <p className="text-slate-400 text-xs mt-1">Mark who is onsite today before assigning areas.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                       <button 
                         onClick={() => {
                           const next: Record<string, StatusOption> = { ...staffStatus };
                           staffList.filter(s => !s.isBuffer).forEach(s => next[s.id] = 'present');
                           setStaffStatus(next);
                           setIsDirty(true);
                           setHasUnsavedChanges(true);
                         }}
                         className="px-4 py-2 bg-emerald-50 text-emerald-600 rounded-xl text-[10px] font-black uppercase tracking-widest border border-emerald-100 hover:bg-emerald-100 transition-all"
                       >
                         All Present
                       </button>
                       <button 
                         onClick={() => setShowResetModal(true)}
                         className="px-4 py-2 bg-slate-50 text-slate-400 rounded-xl text-[10px] font-black uppercase tracking-widest border border-slate-100 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                       >
                         Reset
                       </button>
                    </div>
                  </div>

                  <div className="space-y-8">
                    {/* ONSITE TEAM SECTION */}
                    <div className="space-y-4">
                      <div className="flex items-center justify-between px-2">
                        <h4 className="text-[10px] font-black text-emerald-600 uppercase tracking-widest">Onsite Regular Team</h4>
                        <span className="text-[10px] font-bold text-slate-400">{staffList.filter(s => !s.isBuffer).length} Headcount</span>
                      </div>
                      
                      <div className="space-y-3">
                        {staffList.filter(s => !s.isBuffer).map((staff) => (
                          <div key={staff.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-slate-50/50 rounded-2xl border border-slate-100 group gap-4">
                            <div className="flex items-center gap-4">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs ${
                                 ['present', 'emergency'].includes(staffStatus[staff.id]) ? 'bg-emerald-100 text-emerald-700' :
                                 ['mc', 'upl', 'absent', 'al', 'rep'].includes(staffStatus[staff.id]) ? 'bg-rose-100 text-rose-700' :
                                 staffStatus[staff.id] === 'support_out' ? 'bg-brand-900 text-white' :
                                 'bg-slate-200 text-slate-600'
                              }`}>
                                {staff.name[0]}
                              </div>
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="font-bold text-slate-800 text-sm">{staff.name}</p>
                                  {staff.isFemale && <span className="bg-pink-100 text-pink-600 px-1.5 py-0.5 rounded text-[8px] font-black uppercase">Female</span>}
                                  {staffStatus[staff.id] === 'support_out' && <span className="bg-blue-100 text-blue-600 px-1.5 py-0.5 rounded text-[8px] font-black uppercase">Transfer Out</span>}
                                </div>
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{staff.standardArea || 'Operations'}</p>
                              </div>
                            </div>

                            <div className="flex flex-col gap-2">
                              <div className="flex gap-1 bg-white p-1 rounded-xl shadow-sm border border-slate-200 overflow-x-auto max-w-full">
                                {[
                                  { id: 'present', label: 'P', color: 'emerald' },
                                  { id: 'mc', label: 'MC', color: 'rose' },
                                  { id: 'upl', label: 'UPL', color: 'rose' },
                                    { id: 'al', label: 'AL', color: 'rose' },
                                  { id: 'absent', label: 'A', color: 'rose' },
                                  { id: 'off', label: 'OFF', color: 'slate' },
                                  { id: 'emergency', label: 'EMR', color: 'amber' },
                                    { id: 'rep', label: 'REP', color: 'amber' },
                                  { id: 'support_out', label: 'OUT', color: 'brand' }
                                ].map((s) => (
                                  <button
                                    key={s.id}
                                    onClick={() => toggleStatus(staff.id, s.id as any)}
                                    className={`min-w-[40px] h-10 px-2 rounded-lg text-[10px] font-black transition-all ${
                                      staffStatus[staff.id] === s.id 
                                        ? s.color === 'brand' ? 'bg-brand-900 text-white shadow-md' : `bg-${s.color}-600 text-white shadow-md` 
                                        : `text-slate-300 hover:text-slate-500`
                                    }`}
                                  >
                                    {s.label}
                                  </button>
                                ))}
                              </div>
                              
                              {staffStatus[staff.id] === 'support_out' && (
                                <div className="flex gap-2">
                                  {['JB', 'KL', 'PJ', 'HQ', 'OTHER'].map(site => (
                                    <button
                                      key={site}
                                      onClick={() => setDestination(staff.id, site)}
                                      className={`flex-1 py-1 rounded-lg text-[8px] font-black uppercase transition-all ${
                                        staffDestinations[staff.id] === site 
                                          ? 'bg-blue-600 text-white border-blue-600' 
                                          : 'bg-white text-slate-400 border border-slate-100 hover:bg-slate-50'
                                      }`}
                                    >
                                      {site}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* SUPPORT MOVEMENT SECTION */}
                    <div className="grid md:grid-cols-2 gap-8 pt-8 border-t border-slate-100">
                      {/* SUPPORT IN LIST (Buffer Staff) */}
                      <div className="space-y-4">
                        <div className="flex items-center gap-2 px-2">
                          <PlusCircle className="w-4 h-4 text-blue-600" />
                          <h4 className="text-[10px] font-black text-blue-600 uppercase tracking-widest">Support IN (Inbound)</h4>
                        </div>
                        <div className="space-y-4">
                          {staffList.filter(s => s.isBuffer).map((staff) => {
                            const isAvailable = staffStatus[staff.id] === 'off' || staffStatus[staff.id] === 'support_in';
                            const isUsed = staffStatus[staff.id] === 'support_in';
                            
                            return (
                              <div key={staff.id} className={`p-4 rounded-2xl border transition-all ${
                                isUsed 
                                  ? 'bg-blue-50 border-blue-200' 
                                  : !isAvailable ? 'bg-rose-50 border-rose-100' : 'bg-slate-50 border-transparent opacity-80'
                              }`}>
                                <div className="space-y-3">
                                  <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-[10px] ${
                                        isUsed ? 'bg-blue-600 text-white' : !isAvailable ? 'bg-rose-500 text-white' : 'bg-slate-200 text-slate-500'
                                      }`}>
                                        {staff.name[0]}
                                      </div>
                                      <div>
                                        <p className="font-bold text-slate-800 text-xs">{staff.name}</p>
                                        <p className="text-[8px] font-black text-slate-400 uppercase">
                                          {isUsed ? 'DEPLOYED ONSITE' : !isAvailable ? 'UNAVAILABLE' : 'BUFFER RESERVE'}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex gap-2">
                                      {!isUsed && (
                                        <div className="flex bg-white rounded-lg p-0.5 border border-slate-200 shadow-sm">
                                          <button 
                                            onClick={() => toggleStatus(staff.id, 'off')}
                                            className={`px-2 py-1 text-[8px] font-black uppercase rounded-md transition-all ${staffStatus[staff.id] === 'off' ? 'bg-emerald-500 text-white shadow-sm' : 'text-slate-400 hover:bg-slate-50'}`}
                                          >
                                            Avail
                                          </button>
                                          {['absent', 'mc', 'upl'].map((st: any) => (
                                            <button 
                                              key={st}
                                              onClick={() => toggleStatus(staff.id, st)}
                                              className={`px-2 py-1 text-[8px] font-black uppercase rounded-md transition-all ${staffStatus[staff.id] === st ? 'bg-rose-500 text-white shadow-sm' : 'text-slate-400 hover:bg-slate-50'}`}
                                            >
                                              {st === 'absent' ? 'NA' : st}
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                      
                                      <button
                                        disabled={!isAvailable && !isUsed}
                                        onClick={() => toggleStatus(staff.id, isUsed ? 'off' : 'support_in')}
                                        className={`px-4 py-2 rounded-xl text-[9px] font-black uppercase tracking-widest transition-all ${
                                          isUsed
                                            ? 'bg-blue-600 text-white shadow-sm'
                                            : !isAvailable ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-white text-slate-400 border border-slate-200 hover:border-blue-300 hover:text-blue-500'
                                        }`}
                                      >
                                        {isUsed ? 'Onsite' : 'Add'}
                                      </button>
                                    </div>
                                  </div>

                                  {!isAvailable && !isUsed && (
                                    <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                                      {['NIGHT SHIFT', 'OTHER SITE', 'LEAVE', 'EMERGENCY'].map(reason => (
                                        <button
                                          key={reason}
                                          onClick={() => setDestination(staff.id, reason)}
                                          className={`whitespace-nowrap px-2 py-1 rounded-md text-[7px] font-black border transition-all ${
                                            staffDestinations[staff.id] === reason 
                                              ? 'bg-rose-600 text-white border-rose-600 shadow-sm' 
                                              : 'bg-white text-rose-400 border-rose-100 hover:bg-rose-50'
                                          }`}
                                        >
                                          {reason}
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                          {staffList.filter(s => s.isBuffer).length === 0 && (
                            <div className="text-center py-6 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                              <p className="text-[10px] font-black text-slate-300 uppercase">No Buffer Staff Configured</p>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* SUPPORT OUT SUMMARY */}
                      <div className="space-y-4">
                        <div className="flex items-center gap-2 px-2">
                          <RefreshCcw className="w-4 h-4 text-orange-600" />
                          <h4 className="text-[10px] font-black text-orange-600 uppercase tracking-widest">Support OUT (Outbound)</h4>
                        </div>
                        <div className="space-y-2">
                          {staffList.filter(s => staffStatus[s.id] === 'support_out').map((staff) => (
                            <div key={staff.id} className="p-4 bg-orange-50 rounded-2xl border border-orange-200">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                  <div className="w-8 h-8 rounded-lg bg-orange-600 text-white flex items-center justify-center font-bold text-[10px]">
                                    {staff.name[0]}
                                  </div>
                                  <div>
                                    <p className="font-bold text-slate-800 text-xs">{staff.name}</p>
                                    <p className="text-[8px] font-black text-orange-400 uppercase">
                                      TO / REASON: {staffDestinations[staff.id] || 'Specify Destination'}
                                    </p>
                                  </div>
                                </div>
                                <Check className="w-4 h-4 text-orange-600" />
                              </div>
                            </div>
                          ))}
                          {staffList.filter(s => staffStatus[s.id] === 'support_out').length === 0 && (
                            <div className="text-center py-6 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                              <p className="text-[10px] font-black text-slate-300 uppercase">No Staff Outbound</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              ) : (
                <motion.div 
                  key="deployment"
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="bg-white p-6 rounded-[32px] shadow-subtle border border-slate-100"
                >
                  <div className="flex items-center justify-between mb-8">
                    <div>
                      <h3 className="font-bold text-slate-800 text-xl">Area Deployment Grid</h3>
                      <p className="text-slate-400 text-xs mt-1">Assign present staff to multiple operation areas.</p>
                    </div>
                    <button 
                      onClick={copyYesterdayDeployment}
                      className="px-4 py-2 bg-blue-50 text-blue-600 rounded-xl text-[10px] font-black uppercase tracking-widest border border-blue-100 flex items-center gap-2"
                    >
                      <RefreshCcw className="w-3 h-3" /> Sync Prev Day
                    </button>
                  </div>

                  <div className="space-y-6">
                    {/* Deployment List includes Buffer Staff if marked as Support IN */}
                    {staffList
                      .filter(s => ['present', 'support_in', 'emergency'].includes(staffStatus[s.id]))
                      .map((staff) => (
                      <div key={staff.id} className="p-5 bg-slate-50/50 rounded-3xl border border-slate-100 space-y-4">
                        <div className="flex justify-between items-center">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-brand-900 flex items-center justify-center text-white text-[10px] font-black">
                              {staff.name[0]}
                            </div>
                            <div>
                               <span className="font-bold text-slate-800 text-sm block">{staff.name}</span>
                               <span className="text-[9px] font-black text-slate-400 uppercase tracking-widest">{staffStatus[staff.id].replace('_', ' ')}</span>
                            </div>
                          </div>
                          <div className="flex gap-1 flex-wrap justify-end">
                            { (staffDeployment[staff.id] || []).map(area => (
                              <span key={area} className="px-2 py-1 bg-brand-900 text-white text-[9px] font-black uppercase rounded-lg shadow-sm">
                                {area}
                              </span>
                            ))}
                            {staffOT[staff.id] && (
                              <span className="px-2 py-1 bg-orange-600 text-white text-[9px] font-black uppercase rounded-lg shadow-sm">
                                OT
                               </span>
                            )}
                          </div>
                        </div>
                        
                        <div className="flex flex-wrap gap-1.5">
                          {(config?.areas || []).map(area => (
                            <button
                              key={area}
                              onClick={() => toggleDeployment(staff.id, area)}
                              className={`px-3 py-2 rounded-xl text-[9px] font-black uppercase tracking-tighter transition-all border ${
                                (staffDeployment[staff.id] || []).includes(area)
                                  ? 'bg-brand-900 text-white border-brand-900 shadow-md transform scale-105'
                                  : 'bg-white text-slate-400 border-slate-100 hover:border-slate-300'
                              }`}
                            >
                              {area}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                          <div>
                            <p className="font-bold text-slate-700 text-xs">Overtime Deployment</p>
                            <p className="text-[9px] text-slate-400 font-medium">Include in OT list for summary</p>
                          </div>
                          <button 
                            onClick={() => setStaffOT(prev => ({ ...prev, [staff.id]: !prev[staff.id] }))}
                            className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase transition-all ${staffOT[staff.id] ? 'bg-orange-600 text-white shadow-md' : 'bg-slate-100 text-slate-400'}`}
                          >
                            {staffOT[staff.id] ? 'OT ACTIVE' : 'MARK OT'}
                          </button>
                        </div>
                      </div>
                    ))}
                    
                    {/* Summary coverage includes Support IN Staff */}
                    {staffList
                      .filter(s => ['present', 'support_in', 'emergency'].includes(staffStatus[s.id])).length === 0 && (
                      <div className="text-center py-20 bg-slate-50 rounded-[40px] border-2 border-dashed border-slate-200">
                        <Users className="w-12 h-12 text-slate-200 mx-auto mb-4" />
                        <p className="text-slate-400 font-bold uppercase text-xs">No Onsite Staff for Deployment</p>
                        <p className="text-slate-300 text-[10px] mt-2">Go to "Step 1: Presence" to mark staff onsite.</p>
                      </div>
                    )}
                  </div>

                  {/* Summary Table requested by user */}
                  {staffList.filter(s => ['present', 'support_in', 'emergency'].includes(staffStatus[s.id])).length > 0 && (
                    <div className="mt-12 bg-slate-50/50 p-8 rounded-[40px] border border-slate-100">
                      <div className="flex items-center justify-between mb-6">
                        <h3 className="text-xl font-black text-slate-800">Operational Coverage Summary</h3>
                        <div className="px-4 py-2 bg-white rounded-xl shadow-sm border border-slate-100 ring-1 ring-slate-100">
                           <span className="text-[10px] font-black text-slate-400 uppercase mr-2">Target met:</span>
                           <span className="text-sm font-bold text-brand-900">{(config?.areas || []).filter(area => staffList.some(s => (staffDeployment[s.id] || []).includes(area))).length} / {(config?.areas || []).length} Areas</span>
                        </div>
                      </div>
                      
                      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {(config?.areas || []).map(area => {
                          const assigned = staffList.filter(s => (staffDeployment[s.id] || []).includes(area));
                          return (
                            <div key={area} className="bg-white p-5 rounded-3xl shadow-subtle border border-slate-100 flex flex-col h-full group hover:border-brand-900/20 transition-all">
                              <div className="flex items-center justify-between mb-4">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{area}</span>
                                <span className={`w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-black ${assigned.length > 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
                                  {assigned.length}
                                </span>
                              </div>
                              <div className="space-y-2 flex-grow">
                                {assigned.map(s => (
                                  <div key={s.id} className="flex items-center gap-2 bg-slate-50/50 p-2 rounded-xl border border-slate-50 transition-colors hover:bg-slate-100">
                                    <div className="w-1 h-1 rounded-full bg-emerald-500" />
                                    <span className="text-xs font-bold text-slate-700 truncate">{s.name}</span>
                                  </div>
                                ))}
                                {assigned.length === 0 && (
                                  <div className="py-4 flex flex-col items-center justify-center opacity-40">
                                    <AlertTriangle className="w-4 h-4 mb-2" />
                                    <span className="text-[9px] font-black uppercase tracking-tight">Requires Attention</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Supervisor Remarks and Auto-Generate */}
                  <div className="mt-8 space-y-4">
                    <div className="flex items-center justify-between px-2">
                       <h3 className="text-xs font-black text-slate-800 uppercase tracking-widest">Supervisor Remarks</h3>
                       <button 
                         onClick={() => {
                           const absents = staffList.filter(s => !s.isBuffer && staffStatus[s.id] === 'absent');
                           const supportInStaff = staffList.filter(s => staffStatus[s.id] === 'support_in' && s.isBuffer);
                           const unavailableBuffer = staffList.filter(s => s.isBuffer && ['mc', 'upl', 'absent'].includes(staffStatus[s.id]));
                           
                           let autoRemarks = [];
                           if (absents.length > 0) {
                             const names = absents.map(s => s.name.toUpperCase()).join(', ');
                             autoRemarks.push(`Due to absence of ${names}, manpower adjustment was required.`);
                           }
                           if (supportInStaff.length > 0) {
                             const names = supportInStaff.map(s => s.name.toUpperCase()).join(', ');
                             autoRemarks.push(`${names} was deployed from buffer team to maintain full operational coverage.`);
                           }
                           if (unavailableBuffer.length > 0) {
                             const details = unavailableBuffer.map(s => `${s.name.toUpperCase()} (${staffDestinations[s.id] || 'NA'})`).join(', ');
                             autoRemarks.push(`Buffer resources unavailable: ${details}.`);
                           }
                           if (autoRemarks.length === 0) {
                             autoRemarks.push("All manpower deployed as planned. No shortage reported.");
                           }
                           setRemarks(autoRemarks.join(' '));
                         }}
                         className="text-[10px] font-black text-blue-600 uppercase flex items-center gap-2 hover:text-blue-700 transition-colors"
                       >
                         <RefreshCcw className="w-3 h-3" /> Auto Generate Remark
                       </button>
                    </div>
                    <textarea 
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Enter operational notes or management observations..."
                      className="w-full bg-slate-50 border-2 border-dashed border-slate-200 rounded-[32px] p-6 text-sm font-medium focus:ring-0 focus:border-brand-900/20 transition-all min-h-[120px]"
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {activeTab === 'HISTORY' && (
        <div className="bg-white p-6 rounded-[32px] shadow-subtle border border-slate-100">
          <div className="flex items-center justify-between mb-8">
            <h3 className="font-bold text-slate-800 text-lg">Attendance History Logs</h3>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input 
                type="text" 
                placeholder="Search by date..."
                className="bg-slate-50 border-none rounded-xl pl-11 pr-4 py-2.5 text-sm font-bold focus:ring-2 focus:ring-brand-900/10 transition-all"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="pb-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest px-4">Date</th>
                  <th className="pb-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest px-4 text-center">Present</th>
                  <th className="pb-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest px-4 text-center">Supp IN/OUT</th>
                  <th className="pb-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest px-4 text-center">MC/Absent</th>
                  <th className="pb-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest px-4 text-center">Onsite</th>
                  <th className="pb-4 text-[10px] font-bold text-slate-400 uppercase tracking-widest px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {history
                  .filter(log => log.date.includes(historySearch))
                  .map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/50 transition-colors group">
                    <td className="py-5 px-4">
                      <p className="font-bold text-slate-800">{format(parseISO(log.date), 'dd MMM yyyy')}</p>
                      <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">{format(parseISO(log.date), 'EEEE')}</p>
                    </td>
                    <td className="py-5 px-4 text-center">
                      <span className="font-bold text-emerald-600">{(log.present || 0) + (log.supportIn || 0) + (log.emergency || 0)}</span>
                    </td>
                    <td className="py-5 px-4 text-center">
                      <span className="font-bold text-blue-600">{log.supportIn || 0} / {log.supportOut || 0}</span>
                    </td>
                    <td className="py-5 px-4 text-center font-bold text-slate-400">
                      {(log.mc || 0) + (log.absent || 0) + (log.upl || 0)}
                    </td>
                    <td className="py-5 px-4 text-center">
                      <span className={`font-black ${(log.present || 0 + (log.supportIn || 0) + (log.emergency || 0)) < 12 ? 'text-rose-600' : 'text-brand-900'}`}>
                        {(log.present || 0) + (log.supportIn || 0) + (log.emergency || 0)}
                      </span>
                    </td>
                    <td className="py-5 px-4 text-right">
                      <div className="flex justify-end gap-2">
                        <button 
                          onClick={() => {
                            setSelectedDate(log.date);
                            setActiveTab('DAILY');
                          }}
                          className="p-2 text-brand-900 bg-brand-50 rounded-lg hover:bg-brand-900 hover:text-white transition-all shadow-sm"
                        >
                          <RefreshCcw className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Reset Attendance Confirmation Modal */}
      <DeleteConfirmModal
        isOpen={showResetModal}
        title="Reset Today's Attendance & Deployment?"
        description="This will reset all staff presence statuses back to default and clear all assigned areas for this date. Any unsaved edits will be cleared. Are you sure you want to proceed?"
        confirmLabel="Reset Attendance"
        isDeleting={false}
        onConfirm={handleConfirmReset}
        onCancel={() => setShowResetModal(false)}
      />

      {/* Concurrent Device Edit Conflict Protection Modal */}
      <ConflictResolutionModal
        isOpen={showConflictModal}
        conflict={conflictData}
        onRefreshData={handleRefreshConflict}
        onForceOverwrite={handleForceOverwriteConflict}
        onCancel={() => setShowConflictModal(false)}
      />
    </div>
  );
}
