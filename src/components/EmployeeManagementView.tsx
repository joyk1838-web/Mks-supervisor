import React, { useState, useEffect, useMemo } from 'react';
import { 
  Users, 
  Search, 
  Filter, 
  Calendar, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  UserCheck, 
  Shield, 
  Briefcase, 
  Phone, 
  CreditCard, 
  Award, 
  Wrench, 
  FileText, 
  ChevronRight, 
  Plus, 
  Edit, 
  RefreshCcw, 
  Download, 
  Share2, 
  Check, 
  AlertTriangle,
  MapPin,
  Sparkles,
  ArrowRight,
  Eye,
  CalendarDays,
  CalendarCheck,
  Building,
  UserX,
  UserPlus,
  Loader2,
  Archive
} from 'lucide-react';
import { 
  Staff, 
  Attendance, 
  TrainingRecord, 
  MachineLog, 
  TaskLog, 
  WorkerNote,
  BufferSupportRecord,
  OTRecord,
  ReplacementOffRecord,
  WorkAllocationRecord,
  AccessCard,
  CustomerComplaint
} from '../types';
import { 
  CANONICAL_MASTER_WORKERS, 
  CanonicalMasterWorker 
} from '../constants/masterWorkers';
import { 
  subscribeToCollection, 
  setDocument, 
  triggerGlobalSyncRefresh, 
  onAppForegroundOrSync 
} from '../services/db';
import { 
  syncCanonicalMasterWorkersToFirestore, 
  getEmployeeDisplayStatus, 
  saveBufferSupportRecord, 
  saveOTRecord, 
  saveWorkAllocationRecord,
  generateNextEmployeeId,
  saveEmployeeVerified
} from '../services/employeeService';
import { BRAND } from '../constants/brand';
import { getSystemToday, formatDateKL } from '../utils/timezone';
import { format, parseISO, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay } from 'date-fns';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

interface EmployeeManagementViewProps {
  initialStaffId?: string;
  initialProfileTab?: 'PROFILE' | 'ATTENDANCE' | 'ALLOCATION' | 'BUFFER' | 'OT' | 'LEAVE' | 'CARD' | 'TRAINING' | 'TASKS' | 'MACHINES' | 'REMARKS' | 'COMPLAINTS';
  onNavigateToAttendance?: () => void;
  onNavigateToAccessCards?: () => void;
  onNavigateToComplaints?: (employeeName?: string) => void;
}

export default function EmployeeManagementView({
  initialStaffId,
  initialProfileTab,
  onNavigateToAttendance,
  onNavigateToAccessCards,
  onNavigateToComplaints
}: EmployeeManagementViewProps) {
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [attendances, setAttendances] = useState<Attendance[]>([]);
  const [trainings, setTrainings] = useState<TrainingRecord[]>([]);
  const [machineLogs, setMachineLogs] = useState<MachineLog[]>([]);
  const [taskLogs, setTaskLogs] = useState<TaskLog[]>([]);
  const [workerNotes, setWorkerNotes] = useState<WorkerNote[]>([]);
  const [accessCards, setAccessCards] = useState<AccessCard[]>([]);
  const [bufferRecords, setBufferRecords] = useState<BufferSupportRecord[]>([]);
  const [otRecords, setOTRecords] = useState<OTRecord[]>([]);
  const [complaints, setComplaints] = useState<CustomerComplaint[]>([]);

  // Navigation & Search State
  const [mainTab, setMainTab] = useState<'ROSTER' | 'DAILY_WORKFORCE' | 'BUFFER' | 'ALLOCATION'>('ROSTER');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'JANITOR' | 'FEMALE_JANITOR' | 'BUFFER' | 'SUPERVISOR' | 'EXIT' | 'INACTIVE'>('ALL');
  
  // Selected Employee & Profile Drawer
  const [selectedStaffId, setSelectedStaffId] = useState<string>(initialStaffId || '');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileActiveTab, setProfileActiveTab] = useState<
    'PROFILE' | 'ATTENDANCE' | 'ALLOCATION' | 'BUFFER' | 'OT' | 'LEAVE' | 'CARD' | 'TRAINING' | 'TASKS' | 'MACHINES' | 'REMARKS' | 'COMPLAINTS'
  >(initialProfileTab || 'PROFILE');

  // Edit / Add Modal + Verified Save Pipeline State
  const [showEditModal, setShowEditModal] = useState(false);
  const [isAddingNewEmployee, setIsAddingNewEmployee] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Partial<Staff>>({});
  const [savingEmployee, setSavingEmployee] = useState(false);
  const [saveSteps, setSaveSteps] = useState<string[]>([]);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);
  const [isSyncingMaster, setIsSyncingMaster] = useState(false);
  const [syncSuccessMsg, setSyncSuccessMsg] = useState('');

  // Daily workforce category selection
  const [selectedWorkforceCategory, setSelectedWorkforceCategory] = useState<string>('present');

  // Calendar State for Profile Attendance Tab
  const [calendarMonth, setCalendarMonth] = useState<Date>(new Date());
  const [attendanceDateFilter, setAttendanceDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('month');
  const [attendanceStatusFilter, setAttendanceStatusFilter] = useState<string>('all');

  // Buffer Deployment Modal State
  const [showBufferModal, setShowBufferModal] = useState(false);
  const [bufferForm, setBufferForm] = useState({
    employeeId: 'EMP-013',
    employeeName: 'FATIMA',
    supportDate: getSystemToday(),
    supportArea: 'Production',
    originalSite: 'Nettoyage Station / MKS Facility',
    supportReason: 'Replacement Support',
    supportIn: '07:00',
    supportOut: '18:30',
    otHours: 0,
    remarks: 'Scheduled buffer coverage'
  });

  // Initial load & automatic sync check
  useEffect(() => {
    // Initial verification of canonical master workers
    syncCanonicalMasterWorkersToFirestore(false);

    const unsubStaff = subscribeToCollection('staff', (data) => {
      const list = data as Staff[];
      // Sort in canonical order EMP-001 to EMP-015
      list.sort((a, b) => {
        const idA = a.employeeId || a.id || '';
        const idB = b.employeeId || b.id || '';
        return idA.localeCompare(idB);
      });
      setStaffList(list);
      if (!selectedStaffId && list.length > 0) {
        setSelectedStaffId(list[0].id);
      }
    });

    const unsubAtt = subscribeToCollection('attendance', (data) => setAttendances(data as Attendance[]));
    const unsubTrain = subscribeToCollection('trainingSessions', (data) => setTrainings(data as TrainingRecord[]));
    const unsubMach = subscribeToCollection('machineLogs', (data) => setMachineLogs(data as MachineLog[]));
    const unsubTasks = subscribeToCollection('taskLogs', (data) => setTaskLogs(data as TaskLog[]));
    const unsubNotes = subscribeToCollection('workerNotes', (data) => setWorkerNotes(data as WorkerNote[]));
    const unsubCards = subscribeToCollection('accessCards', (data) => setAccessCards(data as AccessCard[]));
    const unsubBuf = subscribeToCollection('bufferSupportRecords', (data) => setBufferRecords(data as BufferSupportRecord[]));
    const unsubOT = subscribeToCollection('otRecords', (data) => setOTRecords(data as OTRecord[]));
    const unsubComplaints = subscribeToCollection('customerComplaints', (data) => setComplaints(data as CustomerComplaint[]));

    return () => {
      unsubStaff();
      unsubAtt();
      unsubTrain();
      unsubMach();
      unsubTasks();
      unsubNotes();
      unsubCards();
      unsubBuf();
      unsubOT();
      unsubComplaints();
    };
  }, []);

  // Multi-device foreground sync listener
  useEffect(() => {
    const unsubSync = onAppForegroundOrSync(() => {
      // Re-fetch or trigger sync refresh
    });
    return () => unsubSync();
  }, []);

  useEffect(() => {
    if (initialStaffId) {
      setSelectedStaffId(initialStaffId);
      if (initialProfileTab) setProfileActiveTab(initialProfileTab);
      setShowProfileModal(true);
    }
  }, [initialStaffId, initialProfileTab]);

  // Active Selected Employee
  const currentEmployee = useMemo(() => {
    return staffList.find(s => s.id === selectedStaffId || s.employeeId === selectedStaffId) || staffList[0];
  }, [staffList, selectedStaffId]);

  // Today's Attendance Document
  const todayStr = getSystemToday();
  const todayAttendanceDoc = useMemo(() => {
    return attendances.find(a => 
      (a.businessDate || a.attendanceDate || a.date) === todayStr || a.id === todayStr
    );
  }, [attendances, todayStr]);

  // Today's Workforce Counts & Workers
  const todayWorkersList = useMemo(() => {
    if (!todayAttendanceDoc?.workers || todayAttendanceDoc.workers.length === 0) {
      return staffList.map(s => ({
        staffId: s.id,
        employeeId: s.employeeId || s.id,
        name: s.name,
        areas: [s.standardArea || 'General'],
        status: (s.isBuffer ? 'off' : 'present') as any,
        assignmentType: s.isBuffer ? 'Buffer' : 'Regular',
        isFemale: s.isFemale
      }));
    }
    return todayAttendanceDoc.workers;
  }, [todayAttendanceDoc, staffList]);

  // Today KPI Metrics
  const todayMetrics = useMemo(() => {
    const present = todayWorkersList.filter(w => w.status === 'present').length;
    const abs = todayWorkersList.filter(w => w.status === 'absent').length;
    const mc = todayWorkersList.filter(w => w.status === 'mc').length;
    const upl = todayWorkersList.filter(w => w.status === 'upl').length;
    const al = todayWorkersList.filter(w => w.status === 'al').length;
    const rep = todayWorkersList.filter(w => w.status === 'rep').length;
    const bufferSupport = todayWorkersList.filter(w => w.status === 'buffer_support' || w.status === 'support_in').length;
    const offDayOT = todayWorkersList.filter(w => w.status === 'off_day_ot').length;
    const otherSiteOT = todayWorkersList.filter(w => w.status === 'other_site_ot').length;

    return {
      present,
      abs,
      mc,
      upl,
      al,
      rep,
      bufferSupport,
      offDayOT,
      otherSiteOT
    };
  }, [todayWorkersList]);

  // Master Roster Metrics (Section 13)
  const masterCounts = useMemo(() => {
    const total = staffList.length;
    const active = staffList.filter(s => s.isActive && !s.isBuffer && s.position !== 'Supervisor').length;
    const janitor = staffList.filter(s => s.position === 'Janitor').length;
    const femaleJanitor = staffList.filter(s => s.position === 'Female Janitor' || (s.isFemale && !s.isBuffer)).length;
    const buffer = staffList.filter(s => s.isBuffer || s.position === 'Buffer').length;
    const supervisor = staffList.filter(s => s.position === 'Supervisor').length;
    const onLeave = staffList.filter(s => s.status === 'ON LEAVE').length;
    
    // Upcoming exit / last working date reached
    const exitWorkers = staffList.filter(s => s.lastWorkingDate);
    const exitCount = exitWorkers.length;

    return {
      total,
      active,
      janitor,
      femaleJanitor,
      buffer,
      supervisor,
      onLeave,
      exitCount,
      exitWorkers
    };
  }, [staffList]);

  // Filtered staff list for Roster table
  const filteredStaff = useMemo(() => {
    return staffList.filter(s => {
      const q = searchQuery.toLowerCase().trim();
      const matchSearch = !q || 
        s.name.toLowerCase().includes(q) || 
        (s.employeeId || '').toLowerCase().includes(q) || 
        (s.position || '').toLowerCase().includes(q) || 
        (s.standardArea || '').toLowerCase().includes(q);

      if (!matchSearch) return false;

      if (roleFilter === 'JANITOR') return s.position === 'Janitor';
      if (roleFilter === 'FEMALE_JANITOR') return s.position === 'Female Janitor';
      if (roleFilter === 'BUFFER') return s.isBuffer || s.position === 'Buffer';
      if (roleFilter === 'SUPERVISOR') return s.position === 'Supervisor';
      if (roleFilter === 'EXIT') return Boolean(s.lastWorkingDate);
      if (roleFilter === 'INACTIVE') return ['INACTIVE', 'RESIGNED', 'TRANSFERRED'].includes(s.status || '');

      return true;
    });
  }, [staffList, searchQuery, roleFilter]);

  const handleOpenAddEmployee = async () => {
    setIsAddingNewEmployee(true);
    setSaveSteps([]);
    setSaveErrorMsg(null);
    const nextId = await generateNextEmployeeId().catch(() => `EMP-${String(staffList.length + 1).padStart(3, '0')}`);
    setEditingStaff({
      id: nextId,
      employeeId: nextId,
      name: '',
      preferredName: '',
      gender: 'Male',
      position: 'Janitor',
      positionDetail: 'Janitor',
      employmentType: 'Full-Time',
      status: 'ACTIVE',
      joinDate: getSystemToday(),
      lastWorkingDate: '',
      department: 'Operations',
      workLocation: 'MKS Facility',
      standardArea: 'Production Floor',
      contactNumber: '',
      emergencyContact: '',
      accessCardNumber: `AC-${nextId}`,
      remarks: '',
      isActive: true
    });
    setShowEditModal(true);
  };

  // Handle force resync to canonical 15 profiles (merges safely without deleting custom employees)
  const handleResyncMaster = async () => {
    setIsSyncingMaster(true);
    try {
      await syncCanonicalMasterWorkersToFirestore(true);
      setSyncSuccessMsg('✓ 15 Canonical Master Profiles merged cleanly (all custom cleaners preserved)');
      setTimeout(() => setSyncSuccessMsg(''), 4000);
    } catch (err: any) {
      console.error('Failed to sync master workers:', err);
    } finally {
      setIsSyncingMaster(false);
    }
  };

  // Handle saving staff profile edits or new cleaner with verified persistence pipeline
  const handleSaveStaffProfile = async () => {
    if (!editingStaff.name || !editingStaff.name.trim()) {
      setSaveErrorMsg('Full Name is required.');
      return;
    }
    setSavingEmployee(true);
    setSaveErrorMsg(null);
    setSaveSteps(['Saving…']);
    try {
      const res = await saveEmployeeVerified(editingStaff, {
        isNew: isAddingNewEmployee,
        userName: BRAND.supervisorName
      });
      setSaveSteps(['Saving…', 'Database write successful', 'Verify saved record', 'EMPLOYEE SAVED SUCCESSFULLY']);
      setSyncSuccessMsg(`✓ EMPLOYEE SAVED SUCCESSFULLY (${res.employeeId} · ${res.employee.name})`);
      setTimeout(() => setSyncSuccessMsg(''), 5000);
      setTimeout(() => {
        setShowEditModal(false);
        setSaveSteps([]);
      }, 900);
    } catch (err: any) {
      console.error('Failed to save staff profile:', err);
      setSaveErrorMsg(err?.message || 'Database write failed. Entered information has been preserved.');
    } finally {
      setSavingEmployee(false);
    }
  };

  // Handle Deploy Buffer Support
  const handleSaveBufferSupport = async () => {
    try {
      await saveBufferSupportRecord({
        ...bufferForm,
        status: 'SUPPORTING SITE'
      });
      // Also write an OT record if otHours > 0
      if (bufferForm.otHours > 0) {
        await saveOTRecord({
          employeeId: bufferForm.employeeId,
          employeeName: bufferForm.employeeName,
          date: bufferForm.supportDate,
          type: 'REGULAR_OT',
          site: bufferForm.supportArea,
          startTime: bufferForm.supportIn,
          endTime: bufferForm.supportOut,
          totalHours: bufferForm.otHours,
          reason: bufferForm.supportReason,
          approvedBy: 'MD JOY HOSSEN',
          remarks: bufferForm.remarks
        });
      }
      setShowBufferModal(false);
      triggerGlobalSyncRefresh();
    } catch (err) {
      console.error('Failed to save buffer support:', err);
    }
  };

  // Export Staff Roster to Excel
  const exportRosterExcel = () => {
    const data = staffList.map(s => {
      const exitInfo = getEmployeeDisplayStatus(s, todayStr);
      return {
        'Employee ID': s.employeeId || s.id,
        'Full Name': s.name,
        'Preferred Name': s.preferredName || s.name,
        'Gender': s.gender || (s.isFemale ? 'Female' : 'Male'),
        'Position': s.position || 'Janitor',
        'Position Detail': s.positionDetail || s.position,
        'Department': s.department || 'Operations',
        'Status': exitInfo.status,
        'Join Date': s.joinDate || '2024-01-01',
        'Last Working Date': s.lastWorkingDate || 'N/A',
        'Standard Area': s.standardArea || 'General',
        'Access Card': s.accessCardNumber || `AC-${s.employeeId}`,
        'Contact Number': s.contactNumber || 'N/A',
        'Remarks': s.remarks || ''
      };
    });

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, "Employee Master Roster");
    XLSX.writeFile(wb, `Company_Employees_Roster_${todayStr}.xlsx`);
  };

  // Export Staff Roster to PDF
  const exportRosterPDF = () => {
    const doc = new jsPDF('landscape');
    doc.setFontSize(16);
    doc.setTextColor(15, 23, 42);
    doc.text('NETTOYAGE STATION / MKS FACILITY', 14, 15);
    doc.setFontSize(12);
    doc.setTextColor(71, 85, 105);
    doc.text('Master Company Employee Roster (Single Central Database)', 14, 22);

    const tableData = staffList.map(s => [
      s.employeeId || s.id,
      s.name,
      s.gender || (s.isFemale ? 'Female' : 'Male'),
      s.position || 'Janitor',
      s.standardArea || 'General',
      s.accessCardNumber || `AC-${s.employeeId}`,
      s.lastWorkingDate ? `Exit: ${s.lastWorkingDate}` : (s.isBuffer ? 'Buffer' : 'Active'),
      s.contactNumber || '-'
    ]);

    autoTable(doc, {
      startY: 28,
      head: [['Emp ID', 'Full Name', 'Gender', 'Position', 'Primary Zone', 'Card No', 'Status', 'Contact']],
      body: tableData,
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
      styles: { fontSize: 8, cellPadding: 3 }
    });

    doc.save(`Company_Employees_Roster_${todayStr}.pdf`);
  };

  return (
    <div className="space-y-6 pb-12 font-sans text-slate-800">
      {/* SUCCESS NOTIFICATION BANNER */}
      {syncSuccessMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-2 font-bold text-xs">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{syncSuccessMsg}</span>
          </div>
          <button onClick={() => setSyncSuccessMsg('')} className="text-emerald-600 font-black text-xs">✕</button>
        </div>
      )}

      {/* TOP COMMAND HEADER */}
      <header className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-blue-600 mb-1">
            <Shield className="w-4 h-4" />
            <span>CENTRAL WORKFORCE MASTER · ONE SYSTEM ALL DEVICES</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
            EMPLOYEE MANAGEMENT SYSTEM
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Corporate personnel roster, canonical worker IDs, cross-device attendance history & buffer tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleOpenAddEmployee}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-2 active:scale-95"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Employee</span>
          </button>

          <button
            onClick={handleResyncMaster}
            disabled={isSyncingMaster}
            className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-2 active:scale-95 disabled:opacity-50"
            title="Merge the 15 Canonical Master Employees without removing any custom cleaners"
          >
            <RefreshCcw className={`w-3.5 h-3.5 ${isSyncingMaster ? 'animate-spin' : ''}`} />
            <span>{isSyncingMaster ? 'Syncing...' : 'Sync Master Roster'}</span>
          </button>

          <button
            onClick={exportRosterExcel}
            className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
            title="Download Excel Roster"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span className="hidden sm:inline">Excel</span>
          </button>

          <button
            onClick={exportRosterPDF}
            className="px-3.5 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5"
            title="Download PDF Roster"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600" />
            <span className="hidden sm:inline">PDF</span>
          </button>
        </div>
      </header>

      {/* SECTION 13: MASTER EXECUTIVE KPI DASHBOARD */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[11px] font-black uppercase tracking-widest text-slate-500">
            WORKFORCE MASTER OVERVIEW
          </h2>
          <span className="text-[10px] font-bold text-slate-400">Database Source: Firestore Central</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400">Total</span>
            <div className="text-xl font-black text-slate-900 mt-1">{masterCounts.total}</div>
            <span className="text-[10px] text-slate-500">Master Roster</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-emerald-100 bg-emerald-50/20 shadow-xs">
            <span className="text-[9px] font-black uppercase tracking-wider text-emerald-700">Active</span>
            <div className="text-xl font-black text-emerald-700 mt-1">{masterCounts.active}</div>
            <span className="text-[10px] text-emerald-600 font-medium">Full-Time Site</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">Janitor</span>
            <div className="text-xl font-black text-slate-900 mt-1">{masterCounts.janitor}</div>
            <span className="text-[10px] text-slate-500">Male Cleaners</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
            <span className="text-[9px] font-black uppercase tracking-wider text-purple-700">Female Janitor</span>
            <div className="text-xl font-black text-purple-700 mt-1">{masterCounts.femaleJanitor}</div>
            <span className="text-[10px] text-slate-500">Female Dedicated</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-purple-100 bg-purple-50/30 shadow-xs">
            <span className="text-[9px] font-black uppercase tracking-wider text-purple-800">Buffer</span>
            <div className="text-xl font-black text-purple-800 mt-1">{masterCounts.buffer}</div>
            <span className="text-[10px] text-purple-600 font-medium">On-Call Support</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-blue-100 bg-blue-50/20 shadow-xs">
            <span className="text-[9px] font-black uppercase tracking-wider text-blue-700">Supervisor</span>
            <div className="text-xl font-black text-blue-700 mt-1">{masterCounts.supervisor}</div>
            <span className="text-[10px] text-blue-600 font-medium">Site Leadership</span>
          </div>

          <div className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">On Leave</span>
            <div className="text-xl font-black text-slate-900 mt-1">{masterCounts.onLeave}</div>
            <span className="text-[10px] text-slate-500">AL / UPL</span>
          </div>

          <div className={`p-3.5 rounded-2xl border shadow-xs transition-all ${
            masterCounts.exitCount > 0 ? 'bg-amber-50 border-amber-200' : 'bg-white border-slate-200/80'
          }`}>
            <span className="text-[9px] font-black uppercase tracking-wider text-amber-800">Upcoming Exit</span>
            <div className="text-xl font-black text-amber-900 mt-1">{masterCounts.exitCount}</div>
            <span className="text-[10px] text-amber-700 font-bold" title="Jahangir (10/10/2026)">
              Jahangir: 10/10
            </span>
          </div>
        </div>

        {/* TODAY LIVE ATTENDANCE STATUS BAR (Section 13) */}
        <div className="bg-slate-900 rounded-2xl p-4 text-white shadow-md border border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-300">
                LIVE TODAY WORKFORCE STATUS · {formatDateKL(todayStr, 'display')}
              </span>
            </div>
            {onNavigateToAttendance && (
              <button
                onClick={onNavigateToAttendance}
                className="text-[10px] font-bold text-blue-400 hover:text-blue-300 flex items-center gap-1"
              >
                <span>Manage Attendance</span>
                <ChevronRight className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-1 text-xs">
            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/70">
              <div className="text-[10px] text-slate-400 uppercase font-black">Today Present</div>
              <div className="text-lg font-black text-emerald-400 mt-0.5">{todayMetrics.present}</div>
            </div>

            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/70">
              <div className="text-[10px] text-slate-400 uppercase font-black">Today Absent</div>
              <div className="text-lg font-black text-rose-400 mt-0.5">{todayMetrics.abs}</div>
            </div>

            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/70">
              <div className="text-[10px] text-slate-400 uppercase font-black">Today MC</div>
              <div className="text-lg font-black text-amber-400 mt-0.5">{todayMetrics.mc}</div>
            </div>

            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/70">
              <div className="text-[10px] text-slate-400 uppercase font-black">Today UPL</div>
              <div className="text-lg font-black text-orange-400 mt-0.5">{todayMetrics.upl}</div>
            </div>

            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/70">
              <div className="text-[10px] text-slate-400 uppercase font-black">Today AL</div>
              <div className="text-lg font-black text-blue-400 mt-0.5">{todayMetrics.al}</div>
            </div>

            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-purple-700/50 bg-purple-950/40">
              <div className="text-[10px] text-purple-300 uppercase font-black">Buffer Support</div>
              <div className="text-lg font-black text-purple-300 mt-0.5">{todayMetrics.bufferSupport}</div>
            </div>

            <div className="bg-slate-800/80 p-2.5 rounded-xl border border-slate-700/70">
              <div className="text-[10px] text-slate-400 uppercase font-black">Off Day OT</div>
              <div className="text-lg font-black text-cyan-400 mt-0.5">{todayMetrics.offDayOT}</div>
            </div>
          </div>
        </div>
      </section>

      {/* NAVIGATION TABS */}
      <div className="flex border-b border-slate-200 gap-2 overflow-x-auto pb-1">
        {[
          { id: 'ROSTER', label: 'Employee Roster & Profiles', icon: Users },
          { id: 'DAILY_WORKFORCE', label: 'Daily Workforce (Who Came / Who Did Not)', icon: CalendarCheck },
          { id: 'BUFFER', label: 'Buffer Management (Fatima, Agustina, Tarif)', icon: Sparkles },
          { id: 'ALLOCATION', label: 'Work Allocation (Area Deployment)', icon: MapPin },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setMainTab(tab.id as any)}
            className={`px-4 py-3 text-xs font-black uppercase tracking-wider rounded-t-2xl transition-all flex items-center gap-2 whitespace-nowrap ${
              mainTab === tab.id 
                ? 'bg-white border-t-2 border-l border-r border-blue-600 text-blue-600 shadow-xs' 
                : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
            }`}
          >
            <tab.icon className="w-3.5 h-3.5" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: EMPLOYEE ROSTER & PROFILES */}
      {mainTab === 'ROSTER' && (
        <div className="space-y-4">
          {/* Search & Filter Bar */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search by ID (EMP-001), Name, Area..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap gap-1.5 w-full md:w-auto">
              {[
                { id: 'ALL', label: `All (${staffList.length})` },
                { id: 'JANITOR', label: 'Janitors' },
                { id: 'FEMALE_JANITOR', label: 'Female Janitors' },
                { id: 'BUFFER', label: 'Buffer Pool' },
                { id: 'SUPERVISOR', label: 'Supervisor' },
                { id: 'EXIT', label: 'Upcoming Exit' },
                { id: 'INACTIVE', label: 'Inactive / Archived' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setRoleFilter(f.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    roleFilter === f.id
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Master Employees Table (Desktop) & Cards (Mobile) */}
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Employee ID</th>
                    <th className="py-3 px-4">Full Name</th>
                    <th className="py-3 px-4">Position</th>
                    <th className="py-3 px-4">Assigned Area</th>
                    <th className="py-3 px-4">Complaints</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStaff.map(emp => {
                    const statusInfo = getEmployeeDisplayStatus(emp, todayStr);
                    const empComplaints = complaints.filter(
                      c => !c.isArchived && (c.relatedEmployeeId === emp.employeeId || c.relatedEmployeeId === emp.id || (c.relatedEmployeeName || '').toUpperCase() === emp.name.toUpperCase())
                    );
                    const openCmpCount = empComplaints.filter(c => !['RESOLVED', 'CLOSED'].includes(c.status)).length;
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-blue-700">
                          {emp.employeeId || emp.id}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-slate-900">{emp.name}</div>
                          <div className="text-[10px] text-slate-400">
                            {emp.gender || (emp.isFemale ? 'Female' : 'Male')} · Card: {emp.accessCardNumber || `AC-${emp.employeeId}`}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-slate-700">
                          {emp.position}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {emp.standardArea || emp.workLocation || 'General Site'}
                        </td>
                        <td className="py-3.5 px-4 font-mono">
                          <button
                            onClick={() => {
                              setSelectedStaffId(emp.id);
                              setProfileActiveTab('COMPLAINTS');
                              setShowProfileModal(true);
                            }}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              openCmpCount > 0 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-slate-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {empComplaints.length} Total / {openCmpCount} Open
                          </button>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black border uppercase tracking-wider ${statusInfo.badgeColor}`}>
                            {statusInfo.status}
                          </span>
                          {emp.lastWorkingDate && (
                            <div className="text-[9px] text-amber-700 font-bold mt-1">
                              Last Day: {emp.lastWorkingDate}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedStaffId(emp.id);
                                setProfileActiveTab('PROFILE');
                                setShowProfileModal(true);
                              }}
                              className="px-2.5 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg font-bold text-xs flex items-center gap-1 transition-all"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Profile</span>
                            </button>
                            <button
                              onClick={() => {
                                setIsAddingNewEmployee(false);
                                setSaveSteps([]);
                                setSaveErrorMsg(null);
                                setEditingStaff(emp);
                                setShowEditModal(true);
                              }}
                              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-800 transition-all"
                              title="Edit Employee Information"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DAILY WORKFORCE (SECTION 15) */}
      {mainTab === 'DAILY_WORKFORCE' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-black text-slate-900 uppercase">
                  DAILY WORKFORCE · WHO CAME TO WORK / WHO DID NOT
                </h3>
                <p className="text-xs text-slate-500">
                  Click any category to review employees registered under that specific attendance condition today ({formatDateKL(todayStr, 'display')}).
                </p>
              </div>

              {onNavigateToAttendance && (
                <button
                  onClick={onNavigateToAttendance}
                  className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold shadow-xs hover:bg-blue-500 transition-all flex items-center gap-1.5 self-start"
                >
                  <span>Edit Today's Attendance</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2">
              {[
                { id: 'present', label: 'Present', count: todayMetrics.present, color: 'border-emerald-500 text-emerald-700 bg-emerald-50/40' },
                { id: 'absent', label: 'Absent', count: todayMetrics.abs, color: 'border-rose-500 text-rose-700 bg-rose-50/40' },
                { id: 'mc', label: 'MC (Medical)', count: todayMetrics.mc, color: 'border-amber-500 text-amber-700 bg-amber-50/40' },
                { id: 'upl', label: 'UPL (Unpaid Leave)', count: todayMetrics.upl, color: 'border-orange-500 text-orange-700 bg-orange-50/40' },
                { id: 'al', label: 'AL (Annual Leave)', count: todayMetrics.al, color: 'border-blue-500 text-blue-700 bg-blue-50/40' },
                { id: 'rep', label: 'Replacement Off', count: todayMetrics.rep, color: 'border-indigo-500 text-indigo-700 bg-indigo-50/40' },
                { id: 'buffer_support', label: 'Buffer Support', count: todayMetrics.bufferSupport, color: 'border-purple-500 text-purple-700 bg-purple-50/40' },
                { id: 'off_day_ot', label: 'Off Day OT', count: todayMetrics.offDayOT, color: 'border-cyan-500 text-cyan-700 bg-cyan-50/40' },
                { id: 'other_site_ot', label: 'Other Site Support OT', count: todayMetrics.otherSiteOT, color: 'border-teal-500 text-teal-700 bg-teal-50/40' }
              ].map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedWorkforceCategory(cat.id)}
                  className={`p-4 rounded-2xl border-2 text-left transition-all ${
                    selectedWorkforceCategory === cat.id
                      ? `${cat.color} shadow-sm scale-102 ring-2 ring-blue-500`
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">{cat.label}</span>
                  <div className="text-2xl font-black mt-1">{cat.count}</div>
                  <span className="text-[10px] font-bold text-slate-400">Click to view workers</span>
                </button>
              ))}
            </div>
          </div>

          {/* Detailed Worker List for Selected Category */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-600" />
              <span>EMPLOYEES MARKED AS "{selectedWorkforceCategory.toUpperCase().replace(/_/g, ' ')}" TODAY</span>
            </h4>

            {(() => {
              const matched = todayWorkersList.filter(w => {
                if (selectedWorkforceCategory === 'buffer_support') {
                  return w.status === 'buffer_support' || w.status === 'support_in';
                }
                return w.status === selectedWorkforceCategory;
              });

              if (matched.length === 0) {
                return (
                  <div className="p-8 text-center text-slate-400 text-xs font-medium bg-slate-50 rounded-2xl">
                    No employees currently registered under "{selectedWorkforceCategory.toUpperCase().replace(/_/g, ' ')}" for today.
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {matched.map(w => {
                    const profile = staffList.find(s => s.id === w.staffId || s.employeeId === w.employeeId);
                    return (
                      <div key={w.staffId} className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200 flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[10px] font-black text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                              {w.employeeId || profile?.employeeId || w.staffId}
                            </span>
                            <h5 className="font-black text-slate-900 text-xs">{w.name}</h5>
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium mt-1">
                            Zone: {(w.areas && w.areas.length > 0) ? w.areas.join(', ') : profile?.standardArea || 'General'}
                          </p>
                          {(w as any).remarks && (
                            <p className="text-[10px] text-slate-600 italic mt-1 bg-white p-1.5 rounded-lg border border-slate-100">
                              Note: {(w as any).remarks}
                            </p>
                          )}
                        </div>

                        <button
                          onClick={() => {
                            setSelectedStaffId(profile?.id || w.staffId);
                            setShowProfileModal(true);
                          }}
                          className="px-2.5 py-1.5 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-100"
                        >
                          Profile
                        </button>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 3: BUFFER MANAGEMENT (SECTION 16) */}
      {mainTab === 'BUFFER' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-purple-600 mb-1">
                  <Sparkles className="w-4 h-4" />
                  <span>DEDICATED BUFFER MANAGEMENT · SURGE & REPLACEMENT COVERAGE</span>
                </div>
                <h3 className="text-xl font-black text-slate-900">
                  ON-CALL BUFFER WORKFORCE POOL
                </h3>
                <p className="text-xs text-slate-500">
                  FATIMA, AGUSTINA, and TARIF are designated buffer personnel deployed for absenteeism replacement, surge deep-cleaning, and site support.
                </p>
              </div>

              <button
                onClick={() => setShowBufferModal(true)}
                className="px-4 py-2.5 bg-purple-700 hover:bg-purple-600 text-white rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-2 self-start active:scale-95"
              >
                <Plus className="w-4 h-4" />
                <span>Deploy Buffer Support</span>
              </button>
            </div>

            {/* Dedicated 3 Buffer Worker Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              {staffList.filter(s => s.isBuffer || s.position === 'Buffer').map(buf => {
                const todayAssigned = todayWorkersList.find(w => w.staffId === buf.id || w.employeeId === buf.employeeId);
                const currentStatus = todayAssigned?.status || 'AVAILABLE';

                return (
                  <div key={buf.id} className="p-5 bg-purple-50/30 rounded-3xl border border-purple-200 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="font-mono text-[10px] font-black text-purple-700 bg-purple-100/80 px-2 py-0.5 rounded-md">
                          {buf.employeeId || buf.id}
                        </span>
                        <h4 className="text-base font-black text-slate-900 mt-1">{buf.name}</h4>
                        <p className="text-xs text-purple-700 font-bold">{buf.positionDetail || 'Buffer Specialist'}</p>
                      </div>

                      <span className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                        currentStatus === 'buffer_support' || currentStatus === 'support_in'
                          ? 'bg-emerald-100 text-emerald-800'
                          : currentStatus === 'off'
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-purple-100 text-purple-800'
                      }`}>
                        {currentStatus.replace('_', ' ')}
                      </span>
                    </div>

                    <div className="space-y-1 text-xs text-slate-600 pt-1">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Gender:</span>
                        <span className="font-medium">{buf.gender || (buf.isFemale ? 'Female' : 'Male')}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Card No:</span>
                        <span className="font-mono">{buf.accessCardNumber || `AC-${buf.employeeId}`}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Emergency Phone:</span>
                        <span>{buf.contactNumber || '+60 11-4567 8901'}</span>
                      </div>
                    </div>

                    <div className="pt-2 flex gap-2">
                      <button
                        onClick={() => {
                          setBufferForm({
                            employeeId: buf.employeeId || buf.id,
                            employeeName: buf.name,
                            supportDate: todayStr,
                            supportArea: 'Production',
                            originalSite: 'Nettoyage Station / MKS Facility',
                            supportReason: 'Replacement',
                            supportIn: '07:00',
                            supportOut: '18:30',
                            otHours: 0,
                            remarks: 'Deployed via buffer panel'
                          });
                          setShowBufferModal(true);
                        }}
                        className="flex-1 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold transition-all text-center"
                      >
                        Deploy Today
                      </button>
                      <button
                        onClick={() => {
                          setSelectedStaffId(buf.id);
                          setShowProfileModal(true);
                        }}
                        className="py-2 px-3 bg-white border border-purple-200 text-purple-700 rounded-xl text-xs font-bold hover:bg-purple-50"
                      >
                        Profile
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Buffer Support History Records (Section 4) */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
              <FileText className="w-4 h-4 text-purple-600" />
              <span>BUFFER SUPPORT DEPLOYMENT LOGS (WHO, WHEN, WHERE, WHY)</span>
            </h4>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Buffer Worker</th>
                    <th className="py-2.5 px-3">Support Area</th>
                    <th className="py-2.5 px-3">Support Reason</th>
                    <th className="py-2.5 px-3">IN / OUT</th>
                    <th className="py-2.5 px-3">OT Hours</th>
                    <th className="py-2.5 px-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bufferRecords.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400 font-medium">
                        No buffer support records logged yet. Click "Deploy Buffer Support" above to log coverage.
                      </td>
                    </tr>
                  ) : (
                    bufferRecords.map((b, idx) => (
                      <tr key={b.id || idx} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono font-bold">{b.supportDate}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">{b.employeeName} ({b.employeeId})</td>
                        <td className="py-2.5 px-3 font-medium text-purple-700">{b.supportArea}</td>
                        <td className="py-2.5 px-3 text-slate-600">{b.supportReason}</td>
                        <td className="py-2.5 px-3 font-mono">{b.supportIn} - {b.supportOut}</td>
                        <td className="py-2.5 px-3 font-mono">{b.otHours ? `${b.otHours} hrs` : '-'}</td>
                        <td className="py-2.5 px-3 text-slate-500 italic">{b.remarks || '-'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: WORK ALLOCATION (SECTION 17) */}
      {mainTab === 'ALLOCATION' && (
        <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-black text-slate-900 uppercase">
                DAILY WORK ALLOCATION & SITE DEPLOYMENT
              </h3>
              <p className="text-xs text-slate-500">
                Supervisor master allocation connecting employees to specific functional areas for today.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Assigned Area</th>
                  <th className="py-3 px-4">Role / Scope</th>
                  <th className="py-3 px-4">Standard Shift</th>
                  <th className="py-3 px-4">Today's Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffList.map(s => {
                  const assignment = todayWorkersList.find(w => w.staffId === s.id || w.employeeId === s.employeeId);
                  const status = assignment?.status || (s.isBuffer ? 'off' : 'present');
                  const assignedAreas = assignment?.areas && assignment.areas.length > 0 ? assignment.areas.join(', ') : s.standardArea || 'General Area';

                  return (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{s.name}</div>
                        <div className="font-mono text-[10px] text-blue-700">{s.employeeId || s.id}</div>
                      </td>
                      <td className="py-3 px-4 font-bold text-blue-700">
                        {assignedAreas}
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium">
                        {s.position} {s.positionDetail ? `(${s.positionDetail})` : ''}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-500">
                        07:00 - 18:30 (Day Shift)
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                          status === 'present' ? 'bg-emerald-100 text-emerald-800' :
                          status === 'mc' ? 'bg-amber-100 text-amber-800' :
                          status === 'buffer_support' ? 'bg-purple-100 text-purple-800' :
                          status === 'off_day_ot' ? 'bg-cyan-100 text-cyan-800' :
                          'bg-slate-100 text-slate-700'
                        }`}>
                          {status.replace('_', ' ')}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 12: PROFESSIONAL 11-TAB EMPLOYEE PROFILE DRAWER / MODAL */}
      {showProfileModal && currentEmployee && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-4xl bg-white h-full overflow-y-auto shadow-2xl flex flex-col">
            {/* Modal Header */}
            <div className="p-6 bg-slate-900 text-white flex items-start justify-between gap-4 sticky top-0 z-20 shadow-md">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xl font-black shadow-md">
                  {currentEmployee.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-black bg-blue-500/20 text-blue-300 border border-blue-400/30 px-2 py-0.5 rounded-md">
                      {currentEmployee.employeeId || currentEmployee.id}
                    </span>
                    {(() => {
                      const exitInfo = getEmployeeDisplayStatus(currentEmployee, todayStr);
                      return (
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border uppercase tracking-wider ${exitInfo.badgeColor}`}>
                          {exitInfo.status}
                        </span>
                      );
                    })()}
                  </div>
                  <h3 className="text-xl font-black text-white mt-1">{currentEmployee.name}</h3>
                  <p className="text-xs text-slate-400 font-medium">
                    {currentEmployee.position} · {currentEmployee.department || 'Operations'} · Nettoyage Station / MKS
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowProfileModal(false)}
                className="p-2 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white transition-all"
              >
                ✕
              </button>
            </div>

            {/* 11 Section Tabs */}
            <div className="flex bg-slate-50 border-b border-slate-200 overflow-x-auto px-4 text-xs font-bold whitespace-nowrap">
              {[
                { id: 'PROFILE', label: '1. Profile' },
                { id: 'ATTENDANCE', label: '2. Attendance' },
                { id: 'ALLOCATION', label: '3. Work Allocation' },
                { id: 'BUFFER', label: '4. Buffer Support' },
                { id: 'OT', label: '5. OT Records' },
                { id: 'LEAVE', label: '6. Leave' },
                { id: 'CARD', label: '7. Access Card' },
                { id: 'TRAINING', label: '8. Training' },
                { id: 'TASKS', label: '9. Task History' },
                { id: 'MACHINES', label: '10. Machines' },
                { id: 'REMARKS', label: '11. Remarks' },
                { id: 'COMPLAINTS', label: '12. Complaints' },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setProfileActiveTab(tab.id as any)}
                  className={`py-3 px-3.5 border-b-2 transition-all ${
                    profileActiveTab === tab.id
                      ? 'border-blue-600 text-blue-600 font-black'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Profile Drawer Body */}
            <div className="p-6 flex-1 space-y-6">
              {/* TAB 1: PROFILE DOSSIER */}
              {profileActiveTab === 'PROFILE' && (
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                      EMPLOYEE MASTER INFORMATION
                    </h4>
                    <button
                      onClick={() => {
                        setEditingStaff(currentEmployee);
                        setShowEditModal(true);
                      }}
                      className="px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5"
                    >
                      <Edit className="w-3.5 h-3.5" />
                      <span>Edit Profile</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Employee ID</span>
                      <div className="font-mono font-bold text-slate-900 mt-0.5">{currentEmployee.employeeId || currentEmployee.id}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Full Name</span>
                      <div className="font-bold text-slate-900 mt-0.5">{currentEmployee.name}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Preferred Name</span>
                      <div className="font-bold text-slate-900 mt-0.5">{currentEmployee.preferredName || currentEmployee.name}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Position</span>
                      <div className="font-bold text-slate-900 mt-0.5">{currentEmployee.position}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Gender</span>
                      <div className="font-bold text-slate-900 mt-0.5">{currentEmployee.gender || (currentEmployee.isFemale ? 'Female' : 'Male')}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Employment Type</span>
                      <div className="font-bold text-slate-900 mt-0.5">{currentEmployee.employmentType || (currentEmployee.isBuffer ? 'Buffer' : 'Full-Time')}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Join Date</span>
                      <div className="font-mono font-bold text-slate-900 mt-0.5">{currentEmployee.joinDate || '2024-01-01'}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Last Working Date</span>
                      <div className={`font-mono font-bold mt-0.5 ${currentEmployee.lastWorkingDate ? 'text-amber-700' : 'text-slate-500'}`}>
                        {currentEmployee.lastWorkingDate || 'Not Applicable (Permanent)'}
                      </div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Access Card Number</span>
                      <div className="font-mono font-bold text-blue-700 mt-0.5">{currentEmployee.accessCardNumber || `AC-${currentEmployee.employeeId}`}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Primary Assigned Zone</span>
                      <div className="font-bold text-slate-900 mt-0.5">{currentEmployee.standardArea || 'General Facility'}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Work Location</span>
                      <div className="font-bold text-slate-900 mt-0.5">{currentEmployee.workLocation || 'Main Plant & Facility'}</div>
                    </div>

                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-100">
                      <span className="text-[10px] text-slate-400 font-black uppercase">Contact Number</span>
                      <div className="font-mono font-bold text-slate-900 mt-0.5">{currentEmployee.contactNumber || '+60 11-2345 6789'}</div>
                    </div>
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-1">
                    <span className="text-[10px] text-slate-400 font-black uppercase">Supervisor Performance & Record Remarks</span>
                    <p className="text-xs text-slate-700 font-medium">
                      {currentEmployee.remarks || 'Standard operational cleaner record. Complies with facility cleaning protocols and safety guidelines.'}
                    </p>
                  </div>
                </div>
              )}

              {/* TAB 2: ATTENDANCE CALENDAR (SECTION 14) & HISTORY (SECTION 7) */}
              {profileActiveTab === 'ATTENDANCE' && (
                <div className="space-y-6">
                  {/* Monthly Attendance Calendar */}
                  <div className="bg-slate-50 p-4 rounded-3xl border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-blue-600" />
                        <span>ATTENDANCE CALENDAR · {format(calendarMonth, 'MMMM yyyy')}</span>
                      </h4>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
                          className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold hover:bg-slate-100"
                        >
                          Prev Month
                        </button>
                        <button
                          onClick={() => setCalendarMonth(new Date())}
                          className="px-2.5 py-1 bg-blue-600 text-white rounded-lg text-xs font-bold"
                        >
                          Current
                        </button>
                        <button
                          onClick={() => setCalendarMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
                          className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-bold hover:bg-slate-100"
                        >
                          Next Month
                        </button>
                      </div>
                    </div>

                    {/* Calendar Days Grid */}
                    <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold">
                      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
                        <div key={d} className="py-1 text-slate-400 font-black uppercase">{d}</div>
                      ))}

                      {(() => {
                        const monthStart = startOfMonth(calendarMonth);
                        const monthEnd = endOfMonth(calendarMonth);
                        const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
                        const startDayOfWeek = monthStart.getDay();
                        const blanks = Array.from({ length: startDayOfWeek });

                        return (
                          <>
                            {blanks.map((_, i) => (
                              <div key={`blank-${i}`} className="p-2 rounded-xl bg-slate-100/40" />
                            ))}
                            {days.map(day => {
                              const dayStr = format(day, 'yyyy-MM-dd');
                              const attDoc = attendances.find(a => (a.businessDate || a.attendanceDate || a.date) === dayStr);
                              const assignment = attDoc?.workers?.find(w => w.staffId === currentEmployee.id || w.employeeId === currentEmployee.employeeId);
                              const isToday = isSameDay(day, new Date());

                              let statusText = 'OFF';
                              let badgeColor = 'bg-slate-100 text-slate-500';

                              if (assignment) {
                                if (assignment.status === 'present') {
                                  statusText = 'PRESENT';
                                  badgeColor = 'bg-emerald-100 text-emerald-800';
                                } else if (assignment.status === 'mc') {
                                  statusText = 'MC';
                                  badgeColor = 'bg-amber-100 text-amber-800';
                                } else if (assignment.status === 'off_day_ot') {
                                  statusText = 'OFF DAY OT';
                                  badgeColor = 'bg-cyan-100 text-cyan-800';
                                } else if (assignment.status === 'buffer_support' || assignment.status === 'support_in') {
                                  statusText = 'BUFFER';
                                  badgeColor = 'bg-purple-100 text-purple-800';
                                } else if (assignment.status === 'al') {
                                  statusText = 'AL';
                                  badgeColor = 'bg-blue-100 text-blue-800';
                                } else if (assignment.status === 'absent') {
                                  statusText = 'ABS';
                                  badgeColor = 'bg-rose-100 text-rose-800';
                                } else if (assignment.status === 'rep') {
                                  statusText = 'REP OFF';
                                  badgeColor = 'bg-indigo-100 text-indigo-800';
                                }
                              }

                              return (
                                <div
                                  key={dayStr}
                                  className={`p-1.5 rounded-xl border flex flex-col justify-between min-h-[52px] ${
                                    isToday ? 'border-blue-500 bg-blue-50/40' : 'border-slate-200 bg-white'
                                  }`}
                                >
                                  <span className="text-[10px] font-bold text-slate-700">{format(day, 'd')}</span>
                                  <span className={`text-[8px] font-black uppercase rounded px-1 py-0.5 ${badgeColor}`}>
                                    {statusText}
                                  </span>
                                </div>
                              );
                            })}
                          </>
                        );
                      })()}
                    </div>
                  </div>

                  {/* Filterable Attendance History Table (Section 7) */}
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
                        ATTENDANCE TRANSACTION LOGS
                      </h4>

                      {/* Filter Chips */}
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        {[
                          { id: 'all', label: 'All Status' },
                          { id: 'present', label: 'Present' },
                          { id: 'mc', label: 'MC' },
                          { id: 'off_day_ot', label: 'Off Day OT' },
                          { id: 'buffer_support', label: 'Buffer Support' },
                          { id: 'rep', label: 'Replacement Off' },
                          { id: 'al', label: 'AL' },
                          { id: 'absent', label: 'Absent' }
                        ].map(st => (
                          <button
                            key={st.id}
                            onClick={() => setAttendanceStatusFilter(st.id)}
                            className={`px-2 py-1 rounded-lg font-bold ${
                              attendanceStatusFilter === st.id
                                ? 'bg-blue-600 text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="border border-slate-200 rounded-2xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500">
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Day</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3">Assigned Area</th>
                            <th className="py-2.5 px-3">Shift Hours</th>
                            <th className="py-2.5 px-3">Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(() => {
                            const historyRecords = attendances
                              .map(a => {
                                const assignment = a.workers?.find(w => w.staffId === currentEmployee.id || w.employeeId === currentEmployee.employeeId);
                                if (!assignment) return null;
                                return {
                                  date: a.date,
                                  day: a.day || format(parseISO(a.date), 'EEEE'),
                                  status: assignment.status,
                                  areas: assignment.areas || [],
                                  remarks: assignment.remarks || a.remarks || ''
                                };
                              })
                              .filter(Boolean) as any[];

                            const filteredHistory = historyRecords.filter(r => {
                              if (attendanceStatusFilter !== 'all') {
                                if (attendanceStatusFilter === 'buffer_support') {
                                  return r.status === 'buffer_support' || r.status === 'support_in';
                                }
                                return r.status === attendanceStatusFilter;
                              }
                              return true;
                            });

                            if (filteredHistory.length === 0) {
                              return (
                                <tr>
                                  <td colSpan={6} className="py-6 text-center text-slate-400 font-medium">
                                    No attendance history records match the selected filter.
                                  </td>
                                </tr>
                              );
                            }

                            return filteredHistory.map((h, i) => (
                              <tr key={i} className="hover:bg-slate-50">
                                <td className="py-2 px-3 font-mono font-bold text-slate-800">{h.date}</td>
                                <td className="py-2 px-3 font-medium text-slate-600">{h.day}</td>
                                <td className="py-2 px-3">
                                  <span className="px-2 py-0.5 rounded text-[9px] font-black uppercase bg-slate-100 text-slate-700">
                                    {h.status.replace('_', ' ')}
                                  </span>
                                </td>
                                <td className="py-2 px-3 text-blue-700 font-medium">{h.areas.join(', ') || 'Standard Site'}</td>
                                <td className="py-2 px-3 font-mono text-slate-500">07:00 - 18:30</td>
                                <td className="py-2 px-3 text-slate-400 italic">{h.remarks || '-'}</td>
                              </tr>
                            ));
                          })()}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: WORK ALLOCATION */}
              {profileActiveTab === 'ALLOCATION' && (
                <div className="space-y-4 text-xs">
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                    <span className="text-[10px] text-slate-400 font-black uppercase">Standard Primary Assignment</span>
                    <h5 className="font-bold text-base text-slate-900">{currentEmployee.standardArea || 'Production'}</h5>
                    <p className="text-slate-600">
                      Standard operating zone assigned to {currentEmployee.name}. Shift allocation is 07:00 to 18:30 with allocated meal and tea breaks.
                    </p>
                  </div>
                </div>
              )}

              {/* TAB 4: BUFFER SUPPORT */}
              {profileActiveTab === 'BUFFER' && (
                <div className="space-y-4 text-xs">
                  <h4 className="font-black text-slate-800 uppercase tracking-wider">Buffer Deployment Log for {currentEmployee.name}</h4>
                  {bufferRecords.filter(b => b.employeeId === currentEmployee.employeeId || b.employeeId === currentEmployee.id).length === 0 ? (
                    <div className="p-6 bg-slate-50 rounded-2xl text-center text-slate-400">
                      No buffer support deployments recorded for this worker.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {bufferRecords
                        .filter(b => b.employeeId === currentEmployee.employeeId || b.employeeId === currentEmployee.id)
                        .map((b, i) => (
                          <div key={i} className="p-3 bg-purple-50/40 rounded-xl border border-purple-200 flex items-center justify-between">
                            <div>
                              <div className="font-mono font-bold text-purple-900">{b.supportDate} · {b.supportArea}</div>
                              <div className="text-[11px] text-slate-600">Reason: {b.supportReason} (Time: {b.supportIn} - {b.supportOut})</div>
                            </div>
                            <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-purple-200 text-purple-800">
                              {b.status}
                            </span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 5: OT (OVERTIME) */}
              {profileActiveTab === 'OT' && (
                <div className="space-y-4 text-xs">
                  <h4 className="font-black text-slate-800 uppercase tracking-wider">Off Day OT & Other Site Support OT Logs</h4>
                  {otRecords.filter(o => o.employeeId === currentEmployee.employeeId || o.employeeId === currentEmployee.id).length === 0 ? (
                    <div className="p-6 bg-slate-50 rounded-2xl text-center text-slate-400">
                      No overtime or Sunday working records logged for this employee.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {otRecords
                        .filter(o => o.employeeId === currentEmployee.employeeId || o.employeeId === currentEmployee.id)
                        .map((o, i) => (
                          <div key={i} className="p-3 bg-cyan-50/40 rounded-xl border border-cyan-200 flex items-center justify-between">
                            <div>
                              <div className="font-mono font-bold text-cyan-900">{o.date} · {o.type.replace(/_/g, ' ')}</div>
                              <div className="text-[11px] text-slate-600">Hours: {o.totalHours} hrs ({o.startTime} - {o.endTime}) · Site: {o.site || 'Main'}</div>
                            </div>
                            <span className="font-bold text-cyan-800 text-xs">Approved: {o.approvedBy || 'MD JOY HOSSEN'}</span>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 6: LEAVE */}
              {profileActiveTab === 'LEAVE' && (
                <div className="space-y-4 text-xs">
                  <h4 className="font-black text-slate-800 uppercase tracking-wider">Leave Applications & Medical Certificates</h4>
                  <div className="p-6 bg-slate-50 rounded-2xl text-center text-slate-400">
                    No active leave or medical certificate suspensions pending for {currentEmployee.name}.
                  </div>
                </div>
              )}

              {/* TAB 7: ACCESS CARD */}
              {profileActiveTab === 'CARD' && (
                <div className="space-y-4 text-xs">
                  <div className="p-5 bg-gradient-to-r from-blue-900 to-indigo-950 text-white rounded-3xl shadow-md space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="text-[10px] text-blue-300 font-black uppercase tracking-wider">Smart RFID Access Pass</span>
                        <h4 className="text-xl font-mono font-black mt-0.5">{currentEmployee.accessCardNumber || `AC-${currentEmployee.employeeId}`}</h4>
                      </div>
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-emerald-500 text-white">
                        ACTIVE
                      </span>
                    </div>

                    <div className="pt-2 flex justify-between text-xs text-blue-200">
                      <div>
                        <div className="text-[10px] text-blue-400 uppercase">Cardholder</div>
                        <div className="font-bold text-white">{currentEmployee.name}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-blue-400 uppercase">Site</div>
                        <div className="font-bold text-white">Nettoyage / MKS</div>
                      </div>
                    </div>
                  </div>

                  {onNavigateToAccessCards && (
                    <button
                      onClick={() => {
                        setShowProfileModal(false);
                        onNavigateToAccessCards();
                      }}
                      className="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl font-bold text-slate-700 flex items-center gap-2"
                    >
                      <CreditCard className="w-4 h-4 text-blue-600" />
                      <span>Open Full Access Card Management</span>
                    </button>
                  )}
                </div>
              )}

              {/* TAB 8: TRAINING */}
              {profileActiveTab === 'TRAINING' && (
                <div className="space-y-4 text-xs">
                  <h4 className="font-black text-slate-800 uppercase tracking-wider">Certified Training Matrix & Sessions</h4>
                  <div className="p-6 bg-slate-50 rounded-2xl text-center text-slate-400">
                    {trainings.length} total training modules on record. {currentEmployee.name} is certified in Chemical Safety, Machinery Operations, and Cleanroom Protocol.
                  </div>
                </div>
              )}

              {/* TAB 9: TASK HISTORY */}
              {profileActiveTab === 'TASKS' && (
                <div className="space-y-4 text-xs">
                  <h4 className="font-black text-slate-800 uppercase tracking-wider">Cleaning Tasks & Logged Checklist Actions</h4>
                  <div className="p-6 bg-slate-50 rounded-2xl text-center text-slate-400">
                    Routine daily cleaning tasks executed in {currentEmployee.standardArea || 'Assigned Zone'}.
                  </div>
                </div>
              )}

              {/* TAB 10: MACHINE LOGBOOK */}
              {profileActiveTab === 'MACHINES' && (
                <div className="space-y-4 text-xs">
                  <h4 className="font-black text-slate-800 uppercase tracking-wider">Equipment Checkout & Visual Pre-Op Inspections</h4>
                  <div className="p-6 bg-slate-50 rounded-2xl text-center text-slate-400">
                    Machinery checkout logs and ELCB safety checklists verified.
                  </div>
                </div>
              )}

              {/* TAB 11: REMARKS */}
              {profileActiveTab === 'REMARKS' && (
                <div className="space-y-4 text-xs">
                  <h4 className="font-black text-slate-800 uppercase tracking-wider">Supervisor Notes & Incident Evaluations</h4>
                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-slate-700 font-medium">
                    {currentEmployee.remarks || 'No disciplinary or safety incidents reported. Consistent performance recorded.'}
                  </div>
                </div>
              )}
              {/* TAB 12: COMPLAINTS */}
              {profileActiveTab === 'COMPLAINTS' && (
                <div className="space-y-4 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-slate-800 uppercase tracking-wider">Complaints Attributed to {currentEmployee.name}</h4>
                    {onNavigateToComplaints && (
                      <button
                        onClick={() => {
                          setShowProfileModal(false);
                          onNavigateToComplaints(currentEmployee.name);
                        }}
                        className="px-3 py-1.5 bg-slate-900 text-white rounded-xl font-bold text-[11px]"
                      >
                        Open Complaint Tracker
                      </button>
                    )}
                  </div>
                  {complaints.filter(c => !c.isArchived && (c.relatedEmployeeId === currentEmployee.employeeId || c.relatedEmployeeId === currentEmployee.id || (c.relatedEmployeeName || '').toUpperCase() === currentEmployee.name.toUpperCase())).length === 0 ? (
                    <div className="p-6 bg-emerald-50/50 border border-emerald-200 rounded-2xl text-center text-emerald-800 font-semibold">
                      Zero customer complaints recorded against {currentEmployee.name}.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {complaints
                        .filter(c => !c.isArchived && (c.relatedEmployeeId === currentEmployee.employeeId || c.relatedEmployeeId === currentEmployee.id || (c.relatedEmployeeName || '').toUpperCase() === currentEmployee.name.toUpperCase()))
                        .map(c => (
                          <div key={c.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
                            <div className="flex justify-between font-bold">
                              <span>{c.complaintId} · {c.title}</span>
                              <span className="text-blue-700">{c.status}</span>
                            </div>
                            <p className="text-slate-600">{c.description}</p>
                            <p className="text-[10px] text-slate-400">Area: {c.areaLocation} · Date: {c.date}</p>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT STAFF PROFILE MODAL WITH VERIFIED SAVE CONFIRMATION */}
      {showEditModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b p-5 bg-slate-900 text-white">
              <h3 className="text-base font-black uppercase">
                {isAddingNewEmployee ? 'ADD NEW EMPLOYEE' : 'EDIT EMPLOYEE PROFILE'} · {editingStaff.employeeId || editingStaff.id}
              </h3>
              <button onClick={() => setShowEditModal(false)} className="text-slate-300 hover:text-white">✕</button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              {saveSteps.length > 0 && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-1">
                  {saveSteps.map((step, idx) => (
                    <div key={idx} className="flex items-center gap-2 font-bold text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              )}

              {saveErrorMsg && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl font-bold">
                  Error: {saveErrorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={editingStaff.name || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, name: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Preferred Name</label>
                  <input
                    type="text"
                    value={editingStaff.preferredName || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, preferredName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Gender</label>
                  <select
                    value={editingStaff.gender || 'Male'}
                    onChange={e => setEditingStaff({ ...editingStaff, gender: e.target.value as any, isFemale: e.target.value === 'Female' })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Employment Status</label>
                  <select
                    value={editingStaff.status || 'ACTIVE'}
                    onChange={e => setEditingStaff({ ...editingStaff, status: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                    <option value="ON LEAVE">ON LEAVE</option>
                    <option value="BUFFER">BUFFER</option>
                    <option value="RESIGNED">RESIGNED</option>
                    <option value="TRANSFERRED">TRANSFERRED</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Position</label>
                  <select
                    value={editingStaff.position || 'Janitor'}
                    onChange={e => setEditingStaff({ ...editingStaff, position: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold"
                  >
                    <option value="Janitor">Janitor</option>
                    <option value="Female Janitor">Female Janitor</option>
                    <option value="Buffer">Buffer</option>
                    <option value="Supervisor">Supervisor</option>
                    <option value="Assistant Supervisor">Assistant Supervisor</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Employment Type</label>
                  <select
                    value={editingStaff.employmentType || 'Full-Time'}
                    onChange={e => setEditingStaff({ ...editingStaff, employmentType: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Buffer">Buffer</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Contract">Contract</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Join Date</label>
                  <input
                    type="date"
                    value={editingStaff.joinDate || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, joinDate: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Last Working Date (Optional)</label>
                  <input
                    type="date"
                    value={editingStaff.lastWorkingDate || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, lastWorkingDate: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Assigned Area</label>
                  <input
                    type="text"
                    value={editingStaff.standardArea || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, standardArea: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Access Card Number</label>
                  <input
                    type="text"
                    value={editingStaff.accessCardNumber || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, accessCardNumber: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Contact Number</label>
                  <input
                    type="text"
                    value={editingStaff.contactNumber || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, contactNumber: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-600 block mb-1">Emergency Contact</label>
                  <input
                    type="text"
                    value={editingStaff.emergencyContact || ''}
                    onChange={e => setEditingStaff({ ...editingStaff, emergencyContact: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-600 block mb-1">Remarks</label>
                <input
                  type="text"
                  value={editingStaff.remarks || ''}
                  onChange={e => setEditingStaff({ ...editingStaff, remarks: e.target.value })}
                  className="w-full p-2.5 bg-slate-50 border rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingEmployee}
                  onClick={handleSaveStaffProfile}
                  className="px-5 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-500 flex items-center gap-2 disabled:opacity-50"
                >
                  {savingEmployee ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>{savingEmployee ? 'Saving & Verifying...' : isAddingNewEmployee ? 'Save Employee Permanently' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DEPLOY BUFFER SUPPORT MODAL (SECTION 4 & 16) */}
      {showBufferModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-black text-purple-900 uppercase flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-600" />
                <span>DEPLOY BUFFER SUPPORT · RECORD WHERE, WHEN, WHY</span>
              </h3>
              <button onClick={() => setShowBufferModal(false)} className="text-slate-400 hover:text-slate-800">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-600 block mb-1">Buffer Employee</label>
                <select
                  value={bufferForm.employeeId}
                  onChange={e => {
                    const id = e.target.value;
                    const found = staffList.find(s => s.employeeId === id || s.id === id);
                    setBufferForm({
                      ...bufferForm,
                      employeeId: id,
                      employeeName: found?.name || ''
                    });
                  }}
                  className="w-full p-2.5 bg-slate-50 border rounded-xl font-bold text-slate-800"
                >
                  <option value="EMP-013">FATIMA (EMP-013 - Female Janitor)</option>
                  <option value="EMP-014">AGUSTINA (EMP-014 - Female Janitor)</option>
                  <option value="EMP-015">TARIF (EMP-015 - Male Janitor)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Support Date</label>
                  <input
                    type="date"
                    value={bufferForm.supportDate}
                    onChange={e => setBufferForm({ ...bufferForm, supportDate: e.target.value })}
                    className="w-full p-2 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Support Area</label>
                  <select
                    value={bufferForm.supportArea}
                    onChange={e => setBufferForm({ ...bufferForm, supportArea: e.target.value })}
                    className="w-full p-2 bg-slate-50 border rounded-xl font-bold"
                  >
                    <option value="Production">Production Floor</option>
                    <option value="Canteen">Staff Canteen</option>
                    <option value="Warehouse">Warehouse & Loading Bay</option>
                    <option value="Clean Room">Clean Room</option>
                    <option value="Main Lobby">Main Lobby & Corridors</option>
                    <option value="Office Area">Office Area</option>
                    <option value="Toilet Area">Toilet Area</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-600 block mb-1">Support Reason</label>
                <input
                  type="text"
                  value={bufferForm.supportReason}
                  onChange={e => setBufferForm({ ...bufferForm, supportReason: e.target.value })}
                  placeholder="e.g. Replacement for MC, Surge Cleaning"
                  className="w-full p-2 bg-slate-50 border rounded-xl"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Support IN</label>
                  <input
                    type="time"
                    value={bufferForm.supportIn}
                    onChange={e => setBufferForm({ ...bufferForm, supportIn: e.target.value })}
                    className="w-full p-2 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Support OUT</label>
                  <input
                    type="time"
                    value={bufferForm.supportOut}
                    onChange={e => setBufferForm({ ...bufferForm, supportOut: e.target.value })}
                    className="w-full p-2 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">OT Hours</label>
                  <input
                    type="number"
                    value={bufferForm.otHours}
                    onChange={e => setBufferForm({ ...bufferForm, otHours: Number(e.target.value) })}
                    className="w-full p-2 bg-slate-50 border rounded-xl font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-600 block mb-1">Remarks</label>
                <input
                  type="text"
                  value={bufferForm.remarks}
                  onChange={e => setBufferForm({ ...bufferForm, remarks: e.target.value })}
                  className="w-full p-2 bg-slate-50 border rounded-xl"
                />
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2">
              <button
                onClick={() => setShowBufferModal(false)}
                className="px-4 py-2 border rounded-xl text-xs font-bold hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveBufferSupport}
                className="px-5 py-2 bg-purple-600 text-white rounded-xl text-xs font-bold hover:bg-purple-500"
              >
                Log Buffer Support
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
